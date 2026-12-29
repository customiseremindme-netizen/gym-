import type { Pool } from "mysql2/promise";
import type { Conn } from "../pool";
import { raise, type DbContext } from "../rest/context";
import {
  actorId,
  all,
  bool,
  creditGiftCard,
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
  str,
  tx,
} from "./helpers";

/** Packing, parcels, returns and refunds. One transaction each, with the order row locked. */

const SENT = ["shipped", "in_transit", "out_for_delivery", "delivered"];

async function lockPlacedOrder(conn: Conn, orderId: string) {
  const order = await one(conn, "SELECT * FROM orders WHERE id = ? FOR UPDATE", [orderId]);
  if (!order) raise("ORDER_NOT_FOUND");
  if (order.status !== "placed") raise("ORDER_NOT_PLACED");
  if (order.payment_method !== "cod" && !["paid", "partially_refunded"].includes(order.payment_status)) raise("ORDER_NOT_PAID");
  return order;
}

/**
 * Works out the order's status from its parcels and what came back. A parcel that is
 * booked but not collected yet counts as packed; an order is delivered once every parcel is.
 */
async function refreshFulfilment(conn: Conn, orderId: string, before: string): Promise<string> {
  const sum = await one(
    conn,
    "SELECT SUM(quantity) AS total, SUM(LEAST(shipped_quantity, quantity)) AS packed, SUM(returned_quantity) AS returned FROM order_items WHERE order_id = ?",
    [orderId],
  );
  const parcels = await one(
    conn,
    `SELECT COUNT(DISTINCT s.id) AS n, COUNT(DISTINCT IF(s.status = 'delivered', s.id, NULL)) AS delivered, COALESCE(SUM(IF(s.status IN ('pending', 'packed'), si.quantity, 0)), 0) AS waiting
       FROM shipments s LEFT JOIN shipment_items si ON si.shipment_id = s.id WHERE s.order_id = ? AND s.status NOT IN ('cancelled', 'returned')`,
    [orderId],
  );
  const total = Number(sum?.total ?? 0);
  const packed = Number(sum?.packed ?? 0);
  const returned = Number(sum?.returned ?? 0);
  const shipped = Math.max(0, packed - Number(parcels?.waiting ?? 0));
  const count = Number(parcels?.n ?? 0);
  let next = before;
  if (shipped > 0 && returned >= shipped && shipped >= total) next = "returned";
  else if (shipped >= total && total > 0) next = before === "delivered" || (count > 0 && Number(parcels?.delivered ?? 0) === count) ? "delivered" : "shipped";
  else if (shipped > 0) next = "partially_shipped";
  else if (packed >= total && total > 0) next = "packed";
  else if (["partially_shipped", "shipped"].includes(before)) next = "processing";
  if (next !== before) {
    await exec(
      conn,
      `UPDATE orders SET fulfillment_status = ?,
              shipped_at = IF(? IN ('shipped', 'partially_shipped', 'delivered'), COALESCE(shipped_at, UTC_TIMESTAMP(3)), shipped_at),
              delivered_at = IF(? = 'delivered', COALESCE(delivered_at, UTC_TIMESTAMP(3)), delivered_at) WHERE id = ?`,
      [next, next, next, orderId],
    );
  }
  return next;
}

export async function set_fulfillment_status(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.write");
  const status = String(args.p_status ?? "");
  if (!["unfulfilled", "processing", "packed", "shipped", "delivered", "returned"].includes(status)) raise("INVALID_STATUS");
  const orderId = String(args.p_order_id ?? "");
  await tx(pool, async (conn) => {
    await lockPlacedOrder(conn, orderId);
    if (["shipped", "delivered"].includes(status)) {
      await exec(conn, "UPDATE order_items SET shipped_quantity = quantity WHERE order_id = ?", [orderId]);
      if (status === "delivered") {
        await exec(
          conn,
          "UPDATE shipments SET status = 'delivered', delivered_at = COALESCE(delivered_at, UTC_TIMESTAMP(3)) WHERE order_id = ? AND status NOT IN ('cancelled', 'returned', 'delivered')",
          [orderId],
        );
      }
    } else if (status !== "returned") {
      // Back to "being packed": only what is really in a parcel still counts as sent.
      await exec(
        conn,
        `UPDATE order_items oi
            SET oi.shipped_quantity = COALESCE((SELECT SUM(si.quantity) FROM shipment_items si JOIN shipments s ON s.id = si.shipment_id
                                                 WHERE si.order_item_id = oi.id AND s.status <> 'cancelled'), 0)
          WHERE oi.order_id = ?`,
        [orderId],
      );
    }
    await exec(
      conn,
      `UPDATE orders SET fulfillment_status = ?,
              shipped_at = IF(? IN ('shipped', 'delivered'), COALESCE(shipped_at, UTC_TIMESTAMP(3)), shipped_at),
              delivered_at = IF(? = 'delivered', COALESCE(delivered_at, UTC_TIMESTAMP(3)), delivered_at)
        WHERE id = ?`,
      [status, status, status, orderId],
    );
    const message = String(args.p_message ?? "").trim() || `Order status updated: ${status.replace(/_/g, " ")}.`;
    await orderEvent(conn, orderId, `fulfillment_${status}`, message, bool(args.p_customer_visible) ? "customer" : "internal", actorId(ctx));
  });
  return null;
}

/** Sends some or all items of an order in one parcel. Returns { shipment_id, fulfillment_status }. */
export async function create_shipment(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.write");
  const orderId = String(args.p_order_id ?? "");
  const items = objects(args.p_items);
  const s = (args.p_shipment ?? {}) as Record<string, unknown>;
  if (items.length === 0) raise("NO_ITEMS");
  return tx(pool, async (conn) => {
    const order = await lockPlacedOrder(conn, orderId);
    const sent = s.status === undefined || SENT.includes(String(s.status));
    const shipmentId = (await insertRow(conn, "shipments", {
      order_id: orderId,
      provider: s.provider === "shiprocket" ? "shiprocket" : "manual",
      carrier: left(str(s.carrier), 80),
      tracking_number: left(str(s.tracking_number), 80),
      tracking_url: left(str(s.tracking_url), 500),
      provider_order_id: str(s.provider_order_id),
      provider_shipment_id: str(s.provider_shipment_id),
      awb_code: str(s.awb_code),
      status: str(s.status) ?? "shipped",
      shipped_at: sent ? new Date().toISOString() : null,
    })) as string;
    for (const item of items) {
      const quantity = int(item.quantity);
      const line = await one(conn, "SELECT id, quantity, shipped_quantity FROM order_items WHERE id = ? AND order_id = ? FOR UPDATE", [String(item.order_item_id ?? ""), orderId]);
      if (!line) raise("ITEM_NOT_FOUND");
      if (quantity === null || quantity < 1 || quantity > Number(line.quantity) - Number(line.shipped_quantity)) raise("SHIP_TOO_MANY");
      await insertRow(conn, "shipment_items", { shipment_id: shipmentId, order_item_id: line.id, quantity });
      await exec(conn, "UPDATE order_items SET shipped_quantity = shipped_quantity + ? WHERE id = ?", [quantity, line.id]);
    }
    await insertRow(conn, "shipment_events", { shipment_id: shipmentId, status: str(s.status) ?? "shipped", description: left(str(args.p_note), 300), source: "admin" });
    const status = await refreshFulfilment(conn, orderId, String(order.fulfillment_status));
    const by = s.carrier ? ` with ${String(s.carrier)}` : "";
    const number = s.tracking_number ? `, tracking number ${String(s.tracking_number)}` : "";
    if (sent) await orderEvent(conn, orderId, "shipment", `${status === "partially_shipped" ? "Part of your order is" : "Your order is"} on its way${by}${number}.`, "customer", actorId(ctx));
    else await orderEvent(conn, orderId, "shipment", `Parcel booked${by}. Waiting for collection.`, "internal", actorId(ctx));
    return { shipment_id: shipmentId, fulfillment_status: status };
  });
}

const PARCEL_STATUS = ["pending", "packed", "shipped", "in_transit", "out_for_delivery", "delivered", "returned"];
const PARCEL_NEWS: Record<string, string> = {
  out_for_delivery: "Your parcel is out for delivery today.",
  delivered: "Your parcel was delivered.",
  returned: "The courier is bringing your parcel back to us. We'll get in touch.",
};

/**
 * A parcel moved on, or its tracking details changed. The order's own status follows.
 * Returns { order_id, was, status, order_before, order_after } so the caller knows what to email.
 */
export async function update_shipment(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.write");
  const shipmentId = String(args.p_shipment_id ?? "");
  const s = (args.p_shipment ?? {}) as Record<string, unknown>;
  return tx(pool, async (conn) => {
    const at = await one(conn, "SELECT order_id FROM shipments WHERE id = ?", [shipmentId]);
    if (!at) raise("SHIPMENT_NOT_FOUND");
    const order = await one(conn, "SELECT id, status, fulfillment_status FROM orders WHERE id = ? FOR UPDATE", [at.order_id]);
    const shipment = await one(conn, "SELECT * FROM shipments WHERE id = ? FOR UPDATE", [shipmentId]);
    if (!order || !shipment) raise("SHIPMENT_NOT_FOUND");
    if (shipment.status === "cancelled") raise("SHIPMENT_CANCELLED");
    const status = str(s.status) ?? String(shipment.status);
    if (!PARCEL_STATUS.includes(status)) raise("INVALID_STATUS");
    const pick = (key: string, max: number) => (key in s ? left(str(s[key]), max) : (shipment[key] as string | null));
    await exec(
      conn,
      `UPDATE shipments SET carrier = ?, tracking_number = ?, tracking_url = ?, awb_code = ?, status = ?,
              shipped_at = IF(? IN ('shipped', 'in_transit', 'out_for_delivery', 'delivered'), COALESCE(shipped_at, UTC_TIMESTAMP(3)), shipped_at),
              delivered_at = IF(? = 'delivered', COALESCE(delivered_at, UTC_TIMESTAMP(3)), NULL) WHERE id = ?`,
      [pick("carrier", 80), pick("tracking_number", 80), pick("tracking_url", 500), pick("awb_code", 80), status, status, status, shipmentId],
    );
    let after = String(order.fulfillment_status);
    if (status !== shipment.status) {
      if (bool(args.p_log, true)) await insertRow(conn, "shipment_events", { shipment_id: shipmentId, status, description: left(str(args.p_note), 300), source: "admin" });
      if (order.status === "placed") after = await refreshFulfilment(conn, String(order.id), after);
      const wasWaiting = !SENT.includes(String(shipment.status));
      const by = pick("carrier", 80) ? ` with ${pick("carrier", 80)}` : "";
      const number = pick("tracking_number", 80) ? `, tracking number ${pick("tracking_number", 80)}` : "";
      const news = PARCEL_NEWS[status] ?? (wasWaiting && SENT.includes(status) ? `${after === "partially_shipped" ? "Part of your order is" : "Your order is"} on its way${by}${number}.` : null);
      if (news) await orderEvent(conn, String(order.id), "shipment", status === "delivered" && after === "delivered" ? "Your order was delivered." : news, "customer", actorId(ctx));
    }
    return { order_id: String(order.id), was: String(shipment.status), status, order_before: String(order.fulfillment_status), order_after: after };
  });
}

/** Takes a parcel back off the order (made by mistake, or never collected). */
export async function cancel_shipment(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.write");
  const shipmentId = String(args.p_shipment_id ?? "");
  await tx(pool, async (conn) => {
    const at = await one(conn, "SELECT order_id FROM shipments WHERE id = ?", [shipmentId]);
    if (!at) raise("SHIPMENT_NOT_FOUND");
    const order = await one(conn, "SELECT id, fulfillment_status FROM orders WHERE id = ? FOR UPDATE", [at.order_id]);
    const shipment = await one(conn, "SELECT id, order_id, status FROM shipments WHERE id = ? FOR UPDATE", [shipmentId]);
    if (!shipment) raise("SHIPMENT_NOT_FOUND");
    if (shipment.status === "cancelled") return;
    if (shipment.status === "delivered") raise("SHIPMENT_DELIVERED");
    const items = await all(conn, "SELECT order_item_id, quantity FROM shipment_items WHERE shipment_id = ?", [shipmentId]);
    for (const item of items) {
      await exec(conn, "UPDATE order_items SET shipped_quantity = GREATEST(0, shipped_quantity - ?) WHERE id = ?", [Number(item.quantity), item.order_item_id]);
    }
    await exec(conn, "UPDATE shipments SET status = 'cancelled' WHERE id = ?", [shipmentId]);
    await refreshFulfilment(conn, shipment.order_id, String(order!.fulfillment_status));
    await orderEvent(conn, shipment.order_id, "shipment_cancelled", "A parcel was cancelled. We'll send it again.", "internal", actorId(ctx));
  });
  return null;
}

/** Notes what came back from a customer and, if wanted, puts it back in stock. */
export async function receive_return(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.write");
  const returnId = String(args.p_return_id ?? "");
  const items = objects(args.p_items).filter((i) => (int(i.quantity) ?? 0) > 0);
  if (items.length === 0) raise("NO_ITEMS");
  const actor = actorId(ctx);
  return tx(pool, async (conn) => {
    const request = await one(conn, "SELECT id, order_id, status FROM return_requests WHERE id = ? FOR UPDATE", [returnId]);
    if (!request) raise("RETURN_NOT_FOUND");
    if (!["requested", "approved"].includes(request.status)) raise("RETURN_CLOSED");
    const order = await one(conn, "SELECT id, order_number, fulfillment_status FROM orders WHERE id = ? FOR UPDATE", [request.order_id]);
    let pieces = 0;
    for (const item of items) {
      const quantity = int(item.quantity)!;
      const line = await one(conn, "SELECT id, variant_id, quantity, returned_quantity FROM order_items WHERE id = ? AND order_id = ? FOR UPDATE", [
        String(item.order_item_id ?? ""),
        request.order_id,
      ]);
      if (!line) raise("ITEM_NOT_FOUND");
      if (quantity > Number(line.quantity) - Number(line.returned_quantity)) raise("RETURN_TOO_MANY");
      await exec(conn, "UPDATE order_items SET returned_quantity = returned_quantity + ? WHERE id = ?", [quantity, line.id]);
      pieces += quantity;
      if (bool(item.restock) && line.variant_id) {
        const v = await one(conn, "SELECT id, stock, track_stock FROM product_variants WHERE id = ? FOR UPDATE", [line.variant_id]);
        if (v && Number(v.track_stock)) {
          await moveStock(conn, { id: v.id, stock: Number(v.stock) }, quantity, { reason: "return_restock", note: `Returned from ${order!.order_number}`, orderId: request.order_id, actor });
        }
      }
    }
    await exec(conn, "UPDATE return_requests SET status = 'received', decided_by = COALESCE(decided_by, ?), decided_at = COALESCE(decided_at, UTC_TIMESTAMP(3)) WHERE id = ?", [actor, returnId]);
    await refreshFulfilment(conn, request.order_id, String(order!.fulfillment_status));
    await orderEvent(conn, request.order_id, "return_received", `We received ${pieces} returned ${pieces === 1 ? "item" : "items"}.`, "customer", actor);
    return request.order_id as string;
  });
}

/**
 * Notes a refund after it was sent (or sends it to a gift card itself).
 * Idempotent per provider refund id.
 *
 * p_provider: razorpay | phonepe (sent back by the payment provider),
 * manual (you sent the money yourself), gift_card (back to the card used for
 * the order) or store_credit (a new gift card, whose code hash is passed in).
 */
export async function record_refund(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "orders.refund");
  const amount = int(args.p_amount_paise);
  if (amount === null || amount <= 0) raise("INVALID_AMOUNT");
  const status = String(args.p_status ?? "");
  if (!["pending", "processed"].includes(status)) raise("INVALID_STATUS");
  const provider = String(args.p_provider ?? "manual");
  if (!["razorpay", "phonepe", "manual", "gift_card", "store_credit"].includes(provider)) raise("INVALID_PROVIDER");
  const orderId = String(args.p_order_id ?? "");
  const providerRefundId = str(args.p_provider_refund_id);
  const returnId = str(args.p_return_id);
  const actor = actorId(ctx);

  return tx(pool, async (conn) => {
    if (providerRefundId) {
      const existing = await one(conn, "SELECT id FROM refunds WHERE provider_refund_id = ? FOR UPDATE", [providerRefundId]);
      if (existing) return existing.id as string;
    }
    const order = await one(
      conn,
      "SELECT order_number, email, customer_name, payment_status, refunded_paise, total_paise, gift_card_id, gift_card_paise FROM orders WHERE id = ? FOR UPDATE",
      [orderId],
    );
    if (!order) raise("ORDER_NOT_FOUND");
    if (!["paid", "partially_refunded", "cod_collected"].includes(order.payment_status)) raise("ORDER_NOT_PAID");
    const total = Number(order.total_paise);
    const newRefunded = Number(order.refunded_paise) + amount;
    if (newRefunded > total) raise("REFUND_EXCEEDS_TOTAL");
    const byProvider = async (names: string[]) =>
      Number((await one(conn, "SELECT COALESCE(SUM(amount_paise), 0) AS s FROM refunds WHERE order_id = ? AND status <> 'failed' AND provider IN (?)", [orderId, names]))!.s);

    // The payment provider can only send back what it received.
    if (["razorpay", "phonepe"].includes(provider) && (await byProvider(["razorpay", "phonepe"])) + amount > total - Number(order.gift_card_paise)) raise("REFUND_EXCEEDS_PAYMENT");
    if (provider === "gift_card") {
      if (!order.gift_card_id || (await byProvider(["gift_card"])) + amount > Number(order.gift_card_paise)) raise("REFUND_EXCEEDS_GIFT_CARD");
      await creditGiftCard(conn, String(order.gift_card_id), amount, { orderId, reason: "refund", actor });
    }
    if (provider === "store_credit") {
      const card = (args.p_gift_card ?? {}) as Record<string, unknown>;
      if (!/^[0-9a-f]{64}$/.test(String(card.code_hash ?? ""))) raise("INVALID_GIFT_CARD");
      const cardId = (await insertRow(conn, "gift_cards", {
        code_hash: card.code_hash,
        last4: String(card.last4 ?? "").slice(0, 4),
        initial_paise: amount,
        balance_paise: amount,
        expires_on: str(card.expires_on),
        recipient_name: order.customer_name,
        recipient_email: order.email,
        note: `Store credit for ${order.order_number}`,
        created_by: actor,
      })) as string;
      await insertRow(conn, "gift_card_transactions", { gift_card_id: cardId, amount_paise: amount, balance_after_paise: amount, reason: "store_credit", actor_id: actor });
    }

    const payment = await one(
      conn,
      "SELECT id FROM payments WHERE order_id = ? AND status IN ('captured', 'authorized', 'partially_refunded') ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
      [orderId],
    );
    const restock = bool(args.p_restock);
    const refundId = (await insertRow(conn, "refunds", {
      order_id: orderId,
      payment_id: ["razorpay", "phonepe"].includes(provider) ? (payment?.id ?? null) : null,
      provider,
      provider_refund_id: providerRefundId,
      amount_paise: amount,
      status,
      reason: left(args.p_reason, 300),
      restocked: restock,
      created_by: actor,
    })) as string;

    const fully = newRefunded >= total;
    await exec(conn, "UPDATE orders SET refunded_paise = ?, payment_status = ? WHERE id = ?", [newRefunded, fully ? "refunded" : "partially_refunded", orderId]);
    if (payment && ["razorpay", "phonepe"].includes(provider)) {
      await exec(conn, "UPDATE payments SET status = ? WHERE id = ?", [fully ? "refunded" : "partially_refunded", payment.id]);
    }
    if (restock) await restockOrderItems(conn, orderId, "return_restock", "Put back in stock with a refund", actor);
    if (returnId) await exec(conn, "UPDATE return_requests SET status = 'completed' WHERE id = ? AND order_id = ?", [returnId, orderId]);
    const how = provider === "store_credit" ? " as store credit" : provider === "gift_card" ? " to your gift card" : "";
    await orderEvent(conn, orderId, "refund", `Refund of ₹${(amount / 100).toFixed(2)}${how} ${status === "processed" ? "sent" : "started"}.`, "customer", actor);
    return refundId;
  });
}

/** Webhook: refund status updates from the payment provider. */
export async function update_refund_status(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const status = String(args.p_status ?? "");
  if (!["pending", "processed", "failed"].includes(status)) raise("INVALID_STATUS");
  await tx(pool, async (conn) => {
    const refund = await one(conn, "SELECT id, order_id, status, amount_paise FROM refunds WHERE provider_refund_id = ? FOR UPDATE", [str(args.p_provider_refund_id)]);
    if (!refund || refund.status === status || refund.status === "failed") return;
    await exec(conn, "UPDATE refunds SET status = ? WHERE id = ?", [status, refund.id]);
    if (status === "failed") {
      const order = await one(conn, "SELECT id, refunded_paise FROM orders WHERE id = ? FOR UPDATE", [refund.order_id]);
      if (!order) return;
      const newRefunded = Math.max(0, Number(order.refunded_paise) - Number(refund.amount_paise));
      await exec(conn, "UPDATE orders SET refunded_paise = ?, payment_status = ?, needs_attention = 1, attention_reason = ? WHERE id = ?", [
        newRefunded,
        newRefunded === 0 ? "paid" : "partially_refunded",
        "A refund failed at the payment provider. Check the refund in their dashboard.",
        order.id,
      ]);
      await orderEvent(conn, order.id, "refund_failed", "Refund failed at the payment provider.", "internal", null);
    }
  });
  return null;
}
