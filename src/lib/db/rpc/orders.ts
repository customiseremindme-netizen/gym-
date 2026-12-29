import type { Pool } from "mysql2/promise";
import type { Conn } from "../pool";
import { raise, type DbContext } from "../rest/context";
import {
  actorId,
  all,
  bool,
  clearOrderCart,
  exec,
  insertRow,
  int,
  left,
  moveStock,
  objects,
  one,
  orderEvent,
  requirePerm,
  requireService,
  restockOrderItems,
  returnGiftCardMoney,
  sqlMs,
  str,
  todayIst,
  tx,
} from "./helpers";

/**
 * Orders and payments — each function runs in ONE database transaction and
 * locks the rows it changes (SELECT ... FOR UPDATE), so two checkouts can
 * never sell the same last pack and a payment confirmed twice (browser +
 * webhook) is only applied once.
 *
 * Error messages (e.g. "INSUFFICIENT_STOCK:SKU") are what the app shows
 * friendly text for.
 */

async function nextOrderNumber(pool: Pool, prefix: string): Promise<string> {
  const conn = await pool.getConnection();
  try {
    await conn.query(
      "INSERT INTO counters (name, value) VALUES ('order_number', LAST_INSERT_ID(1001)) ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(value + 1)",
    );
    const row = await one(conn, "SELECT LAST_INSERT_ID() AS n");
    return `${/^[A-Z0-9]{2,8}$/.test(prefix) ? prefix : "ORD"}-${Number(row!.n)}`;
  } finally {
    conn.release();
  }
}

const ONLINE = ["razorpay", "phonepe", "upi_manual"];

/** What is left to pay after the gift card. */
const dueOf = (order: { total_paise: unknown; gift_card_paise: unknown }) => Number(order.total_paise) - Number(order.gift_card_paise);

/** Checks a discount again under a lock (so usage limits hold with many buyers) and notes its use. */
async function claimDiscount(
  conn: Conn,
  input: { id: string; amount: number; orderId: string; email: string; userId: string | null; status: "reserved" | "used" },
) {
  const d = await one(conn, "SELECT * FROM discounts WHERE id = ? FOR UPDATE", [input.id]);
  const now = Date.now();
  const starts = sqlMs(d?.starts_at);
  const ends = sqlMs(d?.ends_at);
  if (!d || !Number(d.is_active) || (starts !== null && starts > now) || (ends !== null && ends <= now)) raise("DISCOUNT_INVALID");
  if (d.usage_limit !== null) {
    const used = await one(conn, "SELECT COUNT(*) AS n FROM discount_usages WHERE discount_id = ? AND status IN ('reserved', 'used') FOR UPDATE", [d.id]);
    if (Number(used!.n) >= Number(d.usage_limit)) raise("DISCOUNT_LIMIT_REACHED");
  }
  if (d.per_customer_limit !== null) {
    const used = await one(
      conn,
      "SELECT COUNT(*) AS n FROM discount_usages WHERE discount_id = ? AND status IN ('reserved', 'used') AND (LOWER(email) = ? OR (? IS NOT NULL AND user_id = ?)) FOR UPDATE",
      [d.id, input.email, input.userId, input.userId],
    );
    if (Number(used!.n) >= Number(d.per_customer_limit)) raise("DISCOUNT_CUSTOMER_LIMIT");
  }
  if (d.eligibility === "first_order") {
    const earlier = await one(
      conn,
      "SELECT 1 AS x FROM orders WHERE id <> ? AND status = 'placed' AND (email = ? OR (? IS NOT NULL AND user_id = ?)) LIMIT 1",
      [input.orderId, input.email, input.userId, input.userId],
    );
    if (earlier) raise("DISCOUNT_FIRST_ORDER_ONLY");
  }
  await insertRow(conn, "discount_usages", {
    discount_id: d.id,
    order_id: input.orderId,
    user_id: input.userId,
    email: input.email,
    amount_paise: input.amount,
    status: input.status,
  });
}

/** Takes money from a gift card for an order. */
async function takeGiftCardMoney(conn: Conn, cardId: string, amount: number, orderId: string) {
  const card = await one(conn, "SELECT id, balance_paise, status, expires_on FROM gift_cards WHERE id = ? FOR UPDATE", [cardId]);
  if (!card || card.status !== "active" || (card.expires_on && String(card.expires_on) < todayIst())) raise("GIFT_CARD_INVALID");
  if (Number(card.balance_paise) < amount) raise("GIFT_CARD_BALANCE");
  const next = Number(card.balance_paise) - amount;
  await exec(conn, "UPDATE gift_cards SET balance_paise = ? WHERE id = ?", [next, cardId]);
  await insertRow(conn, "gift_card_transactions", { gift_card_id: cardId, order_id: orderId, amount_paise: -amount, balance_after_paise: next, reason: "order" });
}

export async function create_order(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const order = (args.p_order ?? {}) as Record<string, unknown>;
  const items = objects(args.p_items);
  if (items.length === 0) raise("EMPTY_CART");
  if (items.length > 100) raise("TOO_MANY_ITEMS");

  const byStaff = order.source === "admin";
  const email = String(order.email ?? "").trim().toLowerCase();
  const userId = str(order.user_id);
  const pricesIncludeTax = bool(order.prices_include_tax, true);
  const discount = int(order.discount_paise) ?? 0;
  const shipping = int(order.shipping_paise) ?? 0;
  const codFee = int(order.cod_fee_paise) ?? 0;
  const tax = int(order.tax_paise) ?? 0;
  const total = int(order.total_paise);
  if (total === null || total < 0) raise("TOTAL_MISMATCH");
  const giftCardId = str(order.gift_card_id);
  const giftCardPaise = giftCardId ? (int(order.gift_card_paise) ?? 0) : 0;
  if (giftCardPaise < 0 || giftCardPaise > total) raise("TOTAL_MISMATCH");
  const due = total - giftCardPaise;

  const asked = String(order.payment_method ?? "");
  let method = [...ONLINE, "cod", ...(byStaff ? ["manual"] : [])].includes(asked) ? asked : "razorpay";
  // Nothing left to pay: no payment step.
  if (due === 0) method = giftCardPaise > 0 ? "gift_card" : "manual";
  const isCod = method === "cod";
  const isPaid = method === "gift_card" || method === "manual";
  const placed = isCod || isPaid;
  // UPI paid to the shop's own UPI ID is confirmed by staff, and payment links sent by staff take
  // customers a while, so their stock is held longer (up to 3 days).
  const longest = method === "upi_manual" || byStaff ? 72 * 60 : 120;
  const minutes = Math.max(5, Math.min(longest, int(order.reservation_minutes) ?? 30));
  const now = new Date().toISOString();
  const orderNumber = await nextOrderNumber(pool, String(order.order_prefix ?? "ORD"));
  const discounts = objects(order.discounts);

  return tx(pool, async (conn) => {
    const orderId = (await insertRow(conn, "orders", {
      order_number: orderNumber,
      user_id: userId,
      cart_id: str(order.cart_id),
      email,
      phone: order.phone,
      customer_name: order.customer_name,
      shipping_address: order.shipping_address,
      billing_address: order.billing_address ?? null,
      status: placed ? "placed" : "pending_payment",
      payment_status: isCod ? "cod_pending" : isPaid ? "paid" : "unpaid",
      payment_method: method,
      subtotal_paise: 0,
      discount_paise: discount,
      shipping_paise: shipping,
      cod_fee_paise: codFee,
      tax_paise: tax,
      prices_include_tax: pricesIncludeTax,
      tax_breakdown: order.tax_breakdown ?? {},
      total_paise: total,
      discounts: discounts.map((d) => ({ id: str(d.id), title: left(d.title, 120), code: str(d.code), type: str(d.type), amount_paise: int(d.amount_paise) ?? 0 })),
      discount_code: str(order.discount_code),
      gift_card_id: giftCardPaise > 0 ? giftCardId : null,
      gift_card_paise: giftCardPaise,
      shipping_zone_id: str(order.shipping_zone_id),
      shipping_method: order.shipping_method ?? null,
      delivery_date: str(order.delivery_date),
      delivery_slot: str(order.delivery_slot),
      customer_note: str(order.customer_note),
      staff_note: byStaff ? str(order.staff_note) : null,
      tags: byStaff && Array.isArray(order.tags) ? order.tags : [],
      source: byStaff ? "admin" : "online",
      created_by: byStaff ? str(order.created_by) : null,
      access_token_hash: order.access_token_hash,
      reservation_expires_at: placed ? null : new Date(Date.now() + minutes * 60_000).toISOString(),
      marketing_consent: bool(order.marketing_consent),
      whatsapp_updates: bool(order.whatsapp_updates),
      terms_accepted_at: bool(order.terms_accepted) ? now : null,
      placed_at: placed ? now : null,
      paid_at: isPaid ? now : null,
    })) as string;

    // Lock variants in a consistent order to avoid deadlocks between checkouts.
    const sorted = [...items].sort((a, b) => String(a.variant_id).localeCompare(String(b.variant_id)));
    let subtotal = 0;
    let weight = 0;
    let lineDiscounts = 0;
    for (const item of sorted) {
      const qty = int(item.quantity);
      if (qty === null || qty < 1 || qty > 999) raise("INVALID_QUANTITY");
      const v = await one(
        conn,
        `SELECT pv.id, pv.sku, pv.title AS variant_title, pv.price_paise, pv.mrp_paise, pv.cost_paise, pv.stock, pv.track_stock, pv.allow_backorder,
                pv.weight_grams, pv.is_active, p.id AS product_id, p.title AS product_title, p.status AS product_status, p.hsn_code, p.gst_rate
           FROM product_variants pv JOIN products p ON p.id = pv.product_id
          WHERE pv.id = ? FOR UPDATE`,
        [String(item.variant_id ?? "")],
      );
      if (!v) raise(`UNAVAILABLE:${String(item.variant_id ?? "")}`);
      if (!Number(v.is_active) || (v.product_status !== "published" && !byStaff)) raise(`UNAVAILABLE:${v.sku}`);
      if (Number(v.price_paise) !== int(item.unit_price_paise)) raise(`PRICE_CHANGED:${v.sku}`);
      const tracked = Number(v.track_stock) === 1;
      if (tracked && !Number(v.allow_backorder) && Number(v.stock) < qty) raise(`INSUFFICIENT_STOCK:${v.sku}`);

      const lineTotal = Number(v.price_paise) * qty;
      const lineDiscount = int(item.discount_paise) ?? 0;
      if (lineDiscount < 0 || lineDiscount > lineTotal) raise("TOTAL_MISMATCH");
      const image = await one(
        conn,
        "SELECT url FROM product_images WHERE product_id = ? ORDER BY (variant_id = ?) DESC, (variant_id IS NULL) DESC, sort_order, created_at LIMIT 1",
        [v.product_id, v.id],
      );
      await insertRow(conn, "order_items", {
        order_id: orderId,
        product_id: v.product_id,
        variant_id: v.id,
        title: v.product_title,
        variant_title: v.variant_title,
        sku: v.sku,
        image_url: image?.url ?? null,
        unit_price_paise: Number(v.price_paise),
        mrp_paise: Number(v.mrp_paise),
        cost_paise: v.cost_paise === null ? null : Number(v.cost_paise),
        quantity: qty,
        line_total_paise: lineTotal,
        discount_paise: lineDiscount,
        weight_grams: Number(v.weight_grams) * qty,
        hsn_code: v.hsn_code,
        gst_rate: v.gst_rate,
      });
      if (tracked) await moveStock(conn, { id: v.id, stock: Number(v.stock) }, -qty, { reason: "order_reserved", note: `Reserved for ${orderNumber}`, orderId });
      subtotal += lineTotal;
      weight += Number(v.weight_grams) * qty;
      lineDiscounts += lineDiscount;
    }

    if (subtotal !== int(order.subtotal_paise)) raise("TOTAL_MISMATCH");
    if (discount > subtotal || lineDiscounts !== discount) raise("TOTAL_MISMATCH");
    if (discounts.reduce((sum, d) => sum + (int(d.amount_paise) ?? 0), 0) !== discount) raise("TOTAL_MISMATCH");
    let expected = subtotal - discount + shipping + codFee;
    if (!pricesIncludeTax) expected += tax;
    if (total !== expected) raise("TOTAL_MISMATCH");

    await exec(conn, "UPDATE orders SET subtotal_paise = ?, total_weight_grams = ? WHERE id = ?", [subtotal, weight, orderId]);

    for (const d of discounts) {
      const id = str(d.id);
      // Only staff may give a discount that isn't one of the shop's offers.
      if (!id) {
        if (!byStaff) raise("DISCOUNT_INVALID");
        continue;
      }
      await claimDiscount(conn, { id, amount: int(d.amount_paise) ?? 0, orderId, email, userId, status: placed ? "used" : "reserved" });
    }
    if (giftCardId && giftCardPaise > 0) await takeGiftCardMoney(conn, giftCardId, giftCardPaise, orderId);

    if (isCod) {
      await insertRow(conn, "payments", { order_id: orderId, provider: "cod", amount_paise: due, status: "created", method: "cod" });
      await orderEvent(conn, orderId, "placed", "Order placed. Pay with cash or UPI when it arrives.", "customer", null);
      await clearOrderCart(conn, orderId);
    } else if (isPaid) {
      if (method === "manual" && due > 0) {
        await insertRow(conn, "payments", { order_id: orderId, provider: "manual", amount_paise: due, status: "captured", method: left(order.manual_method, 40) ?? "manual" });
      }
      await orderEvent(conn, orderId, "placed", method === "gift_card" ? "Order placed and paid with a gift card." : "Order placed.", "customer", byStaff ? str(order.created_by) : null);
      await clearOrderCart(conn, orderId);
    } else {
      await orderEvent(
        conn,
        orderId,
        "created",
        method === "upi_manual" ? "Order created. Waiting for your UPI payment." : "Order created. Waiting for online payment.",
        method === "upi_manual" ? "customer" : "internal",
        null,
      );
    }
    return { order_id: orderId, order_number: orderNumber, status: placed ? "placed" : "pending_payment", payment_method: method, due_paise: due };
  });
}

export async function attach_provider_order(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const provider = args.p_provider === "phonepe" ? "phonepe" : "razorpay";
  await insertRow(pool, "payments", {
    order_id: args.p_order_id,
    provider,
    provider_order_id: args.p_provider_order_id,
    amount_paise: int(args.p_amount_paise),
    status: "created",
  });
  return null;
}

/** Idempotent: returns paid | already_paid | paid_needs_attention | amount_mismatch */
export async function mark_order_paid(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const orderId = String(args.p_order_id ?? "");
  const providerOrderId = str(args.p_provider_order_id);
  const providerPaymentId = str(args.p_provider_payment_id);
  const amount = int(args.p_amount_paise);
  const method = str(args.p_method);
  const status = args.p_payment_status === "authorized" ? "authorized" : "captured";
  const raw = args.p_raw ?? null;
  const provider = ONLINE.includes(String(args.p_provider)) ? String(args.p_provider) : "razorpay";
  if (!providerPaymentId) raise("MISSING_PAYMENT_ID");

  return tx(pool, async (conn) => {
    const order = await one(conn, "SELECT * FROM orders WHERE id = ? FOR UPDATE", [orderId]);
    if (!order) raise("ORDER_NOT_FOUND");
    // Staff may have noted the money as received another way before an online payment came in as well:
    // that one is recorded too, and the order is flagged below.
    const doubled = order.payment_method === "manual" && order.status === "placed";
    if (order.payment_method !== provider && !doubled) raise("WRONG_PAYMENT_METHOD");

    // Record the payment (one row per provider payment id).
    let payment = await one(conn, "SELECT id, order_id FROM payments WHERE provider_payment_id = ? FOR UPDATE", [providerPaymentId]);
    // A payment reference can only ever pay for one order.
    if (payment && payment.order_id !== orderId) raise("PAYMENT_BELONGS_TO_ANOTHER_ORDER");
    if (!payment) {
      payment = await one(
        conn,
        "SELECT id FROM payments WHERE order_id = ? AND provider = ? AND provider_order_id = ? AND provider_payment_id IS NULL ORDER BY created_at LIMIT 1 FOR UPDATE",
        [orderId, provider, providerOrderId],
      );
    }
    if (!payment) {
      await insertRow(conn, "payments", {
        order_id: orderId,
        provider,
        provider_order_id: providerOrderId,
        provider_payment_id: providerPaymentId,
        amount_paise: amount,
        status,
        method,
        raw,
      });
    } else {
      await exec(
        conn,
        `UPDATE payments
            SET provider_payment_id = ?, amount_paise = ?,
                status = IF(status IN ('refunded', 'partially_refunded'), status, ?),
                method = COALESCE(?, method), raw = COALESCE(?, raw),
                error_code = NULL, error_description = NULL, updated_at = CURRENT_TIMESTAMP(3)
          WHERE id = ?`,
        [providerPaymentId, amount, status, method, raw === null ? null : JSON.stringify(raw), payment.id],
      );
    }

    if (["paid", "refunded", "partially_refunded"].includes(order.payment_status)) {
      const other = await one(
        conn,
        "SELECT 1 AS x FROM payments WHERE order_id = ? AND status IN ('captured', 'authorized') AND provider_payment_id IS NOT NULL AND provider_payment_id <> ? LIMIT 1",
        [orderId, providerPaymentId],
      );
      if (other && !Number(order.needs_attention)) {
        await exec(conn, "UPDATE orders SET needs_attention = 1, attention_reason = ? WHERE id = ?", [
          "More than one successful payment was received for this order. Refund the duplicate payment.",
          orderId,
        ]);
      }
      return "already_paid";
    }

    if (amount !== dueOf(order as never)) {
      await exec(conn, "UPDATE orders SET needs_attention = 1, attention_reason = ? WHERE id = ?", [
        `Payment amount (${amount} paise) does not match the amount due (${dueOf(order as never)} paise). Check this payment with the payment provider.`,
        orderId,
      ]);
      await orderEvent(conn, orderId, "payment_mismatch", "Payment amount did not match the amount due.", "internal", null);
      return "amount_mismatch";
    }

    if (order.status === "pending_payment") {
      await exec(
        conn,
        "UPDATE orders SET status = 'placed', payment_status = 'paid', paid_at = UTC_TIMESTAMP(3), placed_at = UTC_TIMESTAMP(3), reservation_expires_at = NULL WHERE id = ?",
        [orderId],
      );
      await exec(conn, "UPDATE discount_usages SET status = 'used' WHERE order_id = ?", [orderId]);
      await orderEvent(conn, orderId, "paid", "Payment received. Your order is confirmed.", "customer", null);
      await clearOrderCart(conn, orderId);
      return "paid";
    }

    // The reservation had already been released (expired / failed / cancelled)
    // but the customer's payment went through. Try to take the stock and the
    // gift card money again.
    const problems: string[] = [];
    const lines = await all(
      conn,
      "SELECT variant_id, SUM(quantity) AS quantity FROM order_items WHERE order_id = ? AND variant_id IS NOT NULL GROUP BY variant_id ORDER BY variant_id",
      [orderId],
    );
    const take: { id: string; stock: number; quantity: number }[] = [];
    for (const line of lines) {
      const v = await one(conn, "SELECT id, stock, track_stock, allow_backorder FROM product_variants WHERE id = ? FOR UPDATE", [line.variant_id]);
      if (v && !Number(v.track_stock)) continue;
      if (!v || (!Number(v.allow_backorder) && Number(v.stock) < Number(line.quantity))) {
        problems.push("there is not enough stock left");
        break;
      }
      take.push({ id: v.id, stock: Number(v.stock), quantity: Number(line.quantity) });
    }
    if (problems.length === 0) {
      for (const v of take) await moveStock(conn, v, -v.quantity, { reason: "paid_after_expiry", note: "Taken again: the payment arrived after the reservation had ended", orderId });
    }
    if (Number(order.gift_card_paise) > 0 && order.gift_card_id) {
      const card = await one(conn, "SELECT balance_paise, status FROM gift_cards WHERE id = ? FOR UPDATE", [order.gift_card_id]);
      if (card && card.status === "active" && Number(card.balance_paise) >= Number(order.gift_card_paise)) {
        await takeGiftCardMoney(conn, String(order.gift_card_id), Number(order.gift_card_paise), orderId);
      } else {
        problems.push("the gift card money has been spent elsewhere");
      }
    }
    await exec(conn, "UPDATE discount_usages SET status = 'used' WHERE order_id = ?", [orderId]);
    await exec(
      conn,
      `UPDATE orders
          SET status = 'placed', payment_status = 'paid', paid_at = UTC_TIMESTAMP(3), placed_at = COALESCE(placed_at, UTC_TIMESTAMP(3)),
              fulfillment_status = 'unfulfilled', cancelled_at = NULL, cancel_reason = NULL, reservation_expires_at = NULL,
              needs_attention = ?, attention_reason = ?
        WHERE id = ?`,
      [
        problems.length ? 1 : 0,
        problems.length ? `Payment arrived after the reservation had ended and ${problems.join(", and ")}. Restock or refund this order.` : null,
        orderId,
      ],
    );
    await orderEvent(conn, orderId, "paid", "Payment received. Your order is confirmed.", "customer", null);
    await clearOrderCart(conn, orderId);
    return problems.length ? "paid_needs_attention" : "paid";
  });
}

export async function record_payment_failure(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const orderId = String(args.p_order_id ?? "");
  const description = left(args.p_error_description, 500);
  await tx(pool, async (conn) => {
    const providerPaymentId = str(args.p_provider_payment_id);
    if (providerPaymentId) {
      const order = await one(conn, "SELECT total_paise, gift_card_paise FROM orders WHERE id = ?", [orderId]);
      if (order) {
        const existing = await one(conn, "SELECT id FROM payments WHERE provider_payment_id = ? FOR UPDATE", [providerPaymentId]);
        if (existing) {
          await exec(
            conn,
            `UPDATE payments SET status = IF(status IN ('captured', 'authorized', 'refunded', 'partially_refunded'), status, 'failed'),
                    error_code = ?, error_description = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
            [left(args.p_error_code, 100), description, existing.id],
          );
        } else {
          await insertRow(conn, "payments", {
            order_id: orderId,
            provider: args.p_provider === "phonepe" ? "phonepe" : "razorpay",
            provider_order_id: str(args.p_provider_order_id),
            provider_payment_id: providerPaymentId,
            amount_paise: dueOf(order as never),
            status: "failed",
            error_code: left(args.p_error_code, 100),
            error_description: description,
            raw: args.p_raw ?? null,
          });
        }
      }
    }
    await orderEvent(conn, orderId, "payment_failed", `Payment attempt failed: ${(description ?? "unknown reason").slice(0, 200)}`, "internal", null);
  });
  return null;
}

/** Gives back the stock and gift card money of an unpaid order. New status: expired | payment_failed | cancelled */
export async function release_order(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const status = String(args.p_new_status ?? "");
  if (!["expired", "payment_failed", "cancelled"].includes(status)) raise("INVALID_STATUS");
  const orderId = String(args.p_order_id ?? "");
  return tx(pool, async (conn) => {
    const order = await one(conn, "SELECT status, payment_status FROM orders WHERE id = ? FOR UPDATE", [orderId]);
    if (!order || order.status !== "pending_payment" || order.payment_status === "paid") return false;
    await restockOrderItems(conn, orderId, "order_released", `Released: ${status.replace("_", " ")}`, null);
    await returnGiftCardMoney(conn, orderId, "order_released", null);
    await exec(conn, "UPDATE discount_usages SET status = 'released' WHERE order_id = ?", [orderId]);
    await exec(
      conn,
      `UPDATE orders SET status = ?, payment_status = IF(? = 'payment_failed', 'failed', payment_status),
              cancelled_at = UTC_TIMESTAMP(3), cancel_reason = ?, reservation_expires_at = NULL WHERE id = ?`,
      [status, status, left(args.p_reason, 300), orderId],
    );
    const message =
      status === "expired"
        ? "Order expired because payment was not completed in time."
        : status === "payment_failed"
          ? "Payment was not completed. The order was not placed."
          : "Order cancelled before payment.";
    await orderEvent(conn, orderId, status, message, "customer", null);
    return true;
  });
}

/** Cancels an order before anything is shipped. Money paid online is refunded separately; gift card money goes back at once. */
export async function admin_cancel_order(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.cancel");
  const orderId = String(args.p_order_id ?? "");
  const reason = str(args.p_reason);
  const actor = actorId(ctx);
  return tx(pool, async (conn) => {
    const order = await one(conn, "SELECT status, payment_status, fulfillment_status, total_paise, refunded_paise FROM orders WHERE id = ? FOR UPDATE", [orderId]);
    if (!order) raise("ORDER_NOT_FOUND");
    if (["cancelled", "expired", "payment_failed"].includes(order.status)) return "already_closed";
    if (["partially_shipped", "shipped", "delivered", "returned"].includes(order.fulfillment_status)) raise("CANNOT_CANCEL_SHIPPED");
    if (order.status === "pending_payment" || bool(args.p_restock)) {
      await restockOrderItems(conn, orderId, order.status === "pending_payment" ? "order_released" : "order_cancelled", "Order cancelled", actor);
    }
    const givenBack = await returnGiftCardMoney(conn, orderId, "order_cancelled", actor);
    await exec(conn, "UPDATE discount_usages SET status = 'released' WHERE order_id = ?", [orderId]);
    await exec(
      conn,
      `UPDATE orders SET status = 'cancelled', fulfillment_status = 'cancelled',
              payment_status = IF(payment_status = 'cod_pending', 'unpaid', payment_status),
              cancelled_at = UTC_TIMESTAMP(3), cancel_reason = ?, reservation_expires_at = NULL WHERE id = ?`,
      [left(reason, 300), orderId],
    );
    if (givenBack > 0 && ["paid", "partially_refunded"].includes(order.payment_status)) {
      const refunded = Number(order.refunded_paise) + givenBack;
      await insertRow(conn, "refunds", { order_id: orderId, provider: "gift_card", amount_paise: givenBack, status: "processed", reason: "Order cancelled", created_by: actor });
      await exec(conn, "UPDATE orders SET refunded_paise = ?, payment_status = ? WHERE id = ?", [refunded, refunded >= Number(order.total_paise) ? "refunded" : "partially_refunded", orderId]);
    }
    await orderEvent(conn, orderId, "cancelled", `Order cancelled${reason ? `: ${reason.slice(0, 200)}` : "."}`, "customer", actor);
    return "cancelled";
  });
}

export async function mark_cod_collected(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.write");
  const orderId = String(args.p_order_id ?? "");
  await tx(pool, async (conn) => {
    const order = await one(conn, "SELECT payment_method, payment_status FROM orders WHERE id = ? FOR UPDATE", [orderId]);
    if (!order || order.payment_method !== "cod" || order.payment_status !== "cod_pending") raise("NOT_COD_PENDING");
    await exec(conn, "UPDATE orders SET payment_status = 'cod_collected', paid_at = UTC_TIMESTAMP(3) WHERE id = ?", [orderId]);
    await exec(conn, "UPDATE payments SET status = 'captured' WHERE order_id = ? AND provider = 'cod'", [orderId]);
    await orderEvent(conn, orderId, "cod_collected", "Cash on delivery payment collected.", "internal", actorId(ctx));
  });
  return null;
}

/** Staff note that the money for an unpaid order came another way (cash, bank transfer, their own UPI app). */
export async function mark_paid_by_staff(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.write");
  const orderId = String(args.p_order_id ?? "");
  const reference = left(str(args.p_reference), 40);
  await tx(pool, async (conn) => {
    const order = await one(conn, "SELECT status, total_paise, gift_card_paise FROM orders WHERE id = ? FOR UPDATE", [orderId]);
    if (!order) raise("ORDER_NOT_FOUND");
    if (order.status !== "pending_payment") raise("NOT_WAITING_FOR_PAYMENT");
    await insertRow(conn, "payments", {
      order_id: orderId,
      provider: "manual",
      provider_payment_id: `manual:${orderId}`,
      amount_paise: dueOf(order as never),
      status: "captured",
      method: left(str(args.p_method), 40) ?? "manual",
    });
    await exec(
      conn,
      `UPDATE orders SET status = 'placed', payment_status = 'paid', payment_method = 'manual', payment_reference = COALESCE(?, payment_reference),
              paid_at = UTC_TIMESTAMP(3), placed_at = UTC_TIMESTAMP(3), reservation_expires_at = NULL, needs_attention = 0, attention_reason = NULL WHERE id = ?`,
      [reference, orderId],
    );
    await exec(conn, "UPDATE discount_usages SET status = 'used' WHERE order_id = ?", [orderId]);
    await orderEvent(conn, orderId, "paid", "Payment received. Your order is confirmed.", "customer", actorId(ctx));
    await clearOrderCart(conn, orderId);
  });
  return null;
}
