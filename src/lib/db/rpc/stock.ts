import type { Pool } from "mysql2/promise";
import { raise, type DbContext } from "../rest/context";
import { actorId, all, bool, creditGiftCard, heldByOrders, insertRow, int, left, moveStock, one, requirePerm, requireService, str, todayIst, tx } from "./helpers";

/** Stock, batches and gift cards. Every change leaves a history line. */

const REASONS = ["initial", "restock", "adjustment", "correction", "damage", "return_restock"];

/**
 * Adds, takes away or sets the stock of one variant (the packs that can be sold). Returns the new stock.
 * p_counted is what somebody counted on the shelf: packs in orders that aren't sent yet are taken off,
 * which can show that some are missing (a stock below zero).
 */
export async function adjust_stock(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "inventory.write");
  const reason = String(args.p_reason ?? "");
  if (!REASONS.includes(reason)) raise("INVALID_REASON");
  const variantId = String(args.p_variant_id ?? "");
  const counted = int(args.p_counted);
  if (counted !== null && counted < 0) raise("NEGATIVE_STOCK");
  return tx(pool, async (conn) => {
    const v = await one(conn, "SELECT id, stock FROM product_variants WHERE id = ? FOR UPDATE", [variantId]);
    if (!v) raise("VARIANT_NOT_FOUND");
    const setTo = counted !== null ? counted - (await heldByOrders(conn, variantId)) : int(args.p_set_to);
    const delta = setTo !== null ? setTo - Number(v.stock) : (int(args.p_delta) ?? 0);
    if (delta === 0) {
      if (setTo !== null) return Number(v.stock);
      raise("ZERO_DELTA");
    }
    // Taking away can't go below zero; filling up a back-ordered (negative) stock is fine.
    if (counted === null && delta < 0 && Number(v.stock) + delta < 0) raise("NEGATIVE_STOCK");
    return moveStock(conn, { id: v.id, stock: Number(v.stock) }, delta, { reason, note: str(args.p_note), actor: actorId(ctx) });
  });
}

/** Notes a delivery of goods: batch number, dates and lab report, and (usually) adds it to the stock. */
export async function add_stock_batch(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "inventory.write");
  const b = (args.p_batch ?? {}) as Record<string, unknown>;
  const variantId = String(args.p_variant_id ?? "");
  const quantity = int(b.quantity_received);
  const code = str(b.batch_code)?.trim();
  if (!code || quantity === null || quantity < 1) raise("INVALID_BATCH");
  const actor = actorId(ctx);
  return tx(pool, async (conn) => {
    const v = await one(conn, "SELECT id, stock FROM product_variants WHERE id = ? FOR UPDATE", [variantId]);
    if (!v) raise("VARIANT_NOT_FOUND");
    if (await one(conn, "SELECT 1 AS x FROM stock_batches WHERE variant_id = ? AND batch_code = ?", [variantId, code])) raise("BATCH_EXISTS");
    const id = (await insertRow(conn, "stock_batches", {
      variant_id: variantId,
      batch_code: left(code, 60),
      made_on: str(b.made_on),
      best_before: str(b.best_before),
      quantity_received: quantity,
      origin: left(str(b.origin), 160),
      report_url: str(b.report_url),
      note: left(str(b.note), 300),
      created_by: actor,
    })) as string;
    if (bool(args.p_add_to_stock, true)) {
      await moveStock(conn, { id: v.id, stock: Number(v.stock) }, quantity, { reason: "restock", note: `Batch ${code}`, actor });
    }
    return id;
  });
}

/** The batch customers are receiving now: the newest one that is still in date, per variant. */
export async function current_batches(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const rows = await all(
    pool,
    `SELECT b.variant_id, b.batch_code, b.made_on, b.best_before, b.origin, b.report_url
       FROM stock_batches b JOIN product_variants v ON v.id = b.variant_id
      WHERE v.product_id = ? AND (b.best_before IS NULL OR b.best_before >= ?)
      ORDER BY b.created_at ASC`,
    [String(args.p_product_id ?? ""), todayIst()],
  );
  const out: Record<string, { code: string; madeOn: string | null; bestBefore: string | null; origin: string | null; reportUrl: string | null }> = {};
  for (const r of rows) {
    out[String(r.variant_id)] = { code: r.batch_code, madeOn: r.made_on ?? null, bestBefore: r.best_before ?? null, origin: r.origin ?? null, reportUrl: r.report_url ?? null };
  }
  return out;
}

/** Star ratings and units sold in the last 90 days, per product. */
export async function catalog_signals(ctx: DbContext, _args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const ratings = await all(pool, "SELECT product_id, AVG(rating) AS average, COUNT(*) AS n FROM reviews WHERE status = 'approved' GROUP BY product_id");
  const sold = await all(
    pool,
    `SELECT oi.product_id, SUM(oi.quantity) AS units FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status = 'placed' AND o.placed_at >= UTC_TIMESTAMP(3) - INTERVAL 90 DAY AND oi.product_id IS NOT NULL GROUP BY oi.product_id`,
  );
  return {
    ratings: Object.fromEntries(ratings.map((r) => [r.product_id, { average: Math.round(Number(r.average) * 10) / 10, count: Number(r.n) }])),
    sold: Object.fromEntries(sold.map((r) => [r.product_id, Number(r.units)])),
  };
}

// ----------------------------------------------------------------- gift cards
export async function issue_gift_card(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "giftcards.write");
  const c = (args.p_card ?? {}) as Record<string, unknown>;
  const amount = int(c.initial_paise);
  if (!/^[0-9a-f]{64}$/.test(String(c.code_hash ?? "")) || amount === null || amount <= 0) raise("INVALID_GIFT_CARD");
  const actor = actorId(ctx);
  return tx(pool, async (conn) => {
    const id = (await insertRow(conn, "gift_cards", {
      code_hash: c.code_hash,
      last4: String(c.last4 ?? "").slice(0, 4),
      initial_paise: amount,
      balance_paise: amount,
      expires_on: str(c.expires_on),
      recipient_name: left(str(c.recipient_name), 120),
      recipient_email: str(c.recipient_email)?.toLowerCase() ?? null,
      message: left(str(c.message), 300),
      note: left(str(c.note), 300),
      created_by: actor,
    })) as string;
    await insertRow(conn, "gift_card_transactions", { gift_card_id: id, amount_paise: amount, balance_after_paise: amount, reason: "issued", actor_id: actor });
    return id;
  });
}

/** Changes a card's balance by hand (never below zero or above its starting value). Returns the new balance. */
export async function adjust_gift_card(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "giftcards.write");
  const delta = int(args.p_delta_paise);
  if (!delta) raise("ZERO_DELTA");
  const cardId = String(args.p_card_id ?? "");
  return tx(pool, async (conn) => {
    const card = await one(conn, "SELECT id, balance_paise, initial_paise FROM gift_cards WHERE id = ? FOR UPDATE", [cardId]);
    if (!card) raise("GIFT_CARD_NOT_FOUND");
    const next = Number(card.balance_paise) + delta;
    if (next < 0 || next > Number(card.initial_paise)) raise("BALANCE_RANGE");
    await creditGiftCard(conn, cardId, delta, { orderId: null, reason: "adjusted", actor: actorId(ctx) });
    return next;
  });
}
