import { createHash } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Permission } from "@/lib/auth/permissions";
import { q } from "../ddl";
import { withTransaction, type Conn } from "../pool";
import { prepareInsertRow } from "../rows";
import { TABLES } from "../schema";
import { fromDb } from "../values";
import { forbidden, hasPerm, type DbContext } from "../rest/context";

/** Shared helpers for the commerce functions (each runs in one transaction with row locks). */

export function requirePerm(ctx: DbContext, perm: Permission) {
  if (!hasPerm(ctx, perm)) forbidden(`FORBIDDEN: missing permission ${perm}`);
}

export function requireService(ctx: DbContext) {
  if (ctx.kind !== "service") forbidden("FORBIDDEN");
}

export function requireStaff(ctx: DbContext) {
  if (ctx.kind === "service") return;
  if (ctx.kind !== "user" || !ctx.isStaff) forbidden("FORBIDDEN");
}

export const actorId = (ctx: DbContext): string | null => (ctx.kind === "user" ? ctx.userId : null);

export function tx<T>(pool: Pool, fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  return withTransaction(pool, fn);
}

export async function all<T = RowDataPacket>(conn: Conn, sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await conn.query<RowDataPacket[]>(sql, params);
  return rows as T[];
}

export async function one<T = RowDataPacket>(conn: Conn, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await all<T>(conn, sql, params))[0];
}

export async function exec(conn: Conn, sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await conn.query<ResultSetHeader>(sql, params);
  return result;
}

/** Inserts one row with the same defaults/conversions as the data API. Returns its id. */
export async function insertRow(conn: Conn, table: string, input: Record<string, unknown>): Promise<string | number> {
  const def = TABLES[table];
  const row = prepareInsertRow(table, def, input);
  const cols = Object.keys(row);
  const result = await exec(conn, `INSERT INTO ${q(table)} (${cols.map(q).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, cols.map((c) => row[c]));
  const pk = def.primaryKey[0];
  return def.columns[pk].type === "serial" ? result.insertId : (row[pk] as string);
}

/** Converts raw MySQL values of a table's row (booleans, JSON, dates) to app values. */
export function decode<T = Record<string, unknown>>(table: string, row: RowDataPacket | undefined): T | undefined {
  if (!row) return undefined;
  const def = TABLES[table];
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) out[key] = def.columns[key] ? fromDb(def.columns[key], value) : value;
  return out as T;
}

export const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
export const int = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
export const bool = (v: unknown, fallback = false): boolean => (v === null || v === undefined ? fallback : v === true || v === "true" || v === 1);
export const left = (v: unknown, n: number): string | null => (v === null || v === undefined ? null : String(v).slice(0, n));
export const objects = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : []);

/** Milliseconds of a stored UTC date-time, or null. */
export const sqlMs = (v: unknown): number | null => (v ? Date.parse(`${String(v).replace(" ", "T")}Z`) : null);

/** Today's date in India, YYYY-MM-DD. */
export const todayIst = (): string => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/** Orders (as `o`) whose goods are still on the shelf: paid or not, but not sent, cancelled or paid back. */
export const GOODS_STILL_HERE = "o.status IN ('pending_payment','placed') AND o.fulfillment_status IN ('unfulfilled','processing','packed','partially_shipped') AND o.payment_status <> 'refunded'";

/** Packs of a variant that lie on the shelf but belong to an order already. */
export async function heldByOrders(conn: Conn | Pool, variantId: string): Promise<number> {
  const row = await one(conn, `SELECT COALESCE(SUM(oi.quantity - oi.shipped_quantity), 0) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.variant_id = ? AND ${GOODS_STILL_HERE}`, [variantId]);
  return Math.max(0, Number(row?.n ?? 0));
}

/** Adds a line to an order's timeline. */
export async function orderEvent(conn: Conn, orderId: string, type: string, message: string, visibility: "customer" | "internal", actor: string | null) {
  await insertRow(conn, "order_events", { order_id: orderId, type, message: message.slice(0, 1000), visibility, actor_id: actor });
}

export type StockRow = { id: string; sku: string; stock: number; track_stock: number; allow_backorder: number };

/** Changes a variant's stock (the row must already be locked) and writes the history line. */
export async function moveStock(
  conn: Conn,
  variant: { id: string; stock: number },
  delta: number,
  history: { reason: string; note: string | null; orderId?: string | null; actor?: string | null },
): Promise<number> {
  const next = Number(variant.stock) + delta;
  await exec(conn, "UPDATE product_variants SET stock = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [next, variant.id]);
  await insertRow(conn, "inventory_movements", {
    variant_id: variant.id,
    delta,
    stock_after: next,
    reason: history.reason,
    order_id: history.orderId ?? null,
    note: left(history.note, 300),
    actor_id: history.actor ?? null,
  });
  return next;
}

/**
 * Returns whatever stock an order still holds. Worked out from the stock
 * history itself, so it can never return more than was taken, however often
 * it runs, and products without stock counting are left alone.
 */
export async function restockOrderItems(conn: Conn, orderId: string, reason: string, note: string, actor: string | null) {
  const held = await all(conn, "SELECT variant_id, -SUM(delta) AS quantity FROM inventory_movements WHERE order_id = ? GROUP BY variant_id HAVING quantity > 0 ORDER BY variant_id", [
    orderId,
  ]);
  for (const line of held) {
    const variant = await one(conn, "SELECT id, stock FROM product_variants WHERE id = ? FOR UPDATE", [line.variant_id]);
    if (!variant) continue;
    await moveStock(conn, { id: variant.id, stock: Number(variant.stock) }, Number(line.quantity), { reason, note, orderId, actor });
  }
}

/** Puts back the gift card money an order still holds. Returns the amount given back. */
export async function returnGiftCardMoney(conn: Conn, orderId: string, reason: string, actor: string | null): Promise<number> {
  const held = await one(
    conn,
    "SELECT gift_card_id, -SUM(amount_paise) AS amount FROM gift_card_transactions WHERE order_id = ? GROUP BY gift_card_id HAVING amount > 0 LIMIT 1",
    [orderId],
  );
  if (!held) return 0;
  return creditGiftCard(conn, String(held.gift_card_id), Number(held.amount), { orderId, reason, actor });
}

export async function creditGiftCard(conn: Conn, cardId: string, amount: number, info: { orderId: string | null; reason: string; actor: string | null }): Promise<number> {
  const card = await one(conn, "SELECT id, balance_paise, initial_paise FROM gift_cards WHERE id = ? FOR UPDATE", [cardId]);
  if (!card) return 0;
  const next = Math.min(Number(card.initial_paise), Number(card.balance_paise) + amount);
  await exec(conn, "UPDATE gift_cards SET balance_paise = ? WHERE id = ?", [next, cardId]);
  await insertRow(conn, "gift_card_transactions", {
    gift_card_id: cardId,
    order_id: info.orderId,
    amount_paise: amount,
    balance_after_paise: next,
    reason: info.reason,
    actor_id: info.actor,
  });
  return amount;
}

/** Empties the cart an order was placed from (after payment / COD placement). */
export async function clearOrderCart(conn: Conn, orderId: string) {
  const order = await one(conn, "SELECT cart_id FROM orders WHERE id = ?", [orderId]);
  if (!order?.cart_id) return;
  await exec(conn, "DELETE FROM cart_items WHERE cart_id = ?", [order.cart_id]);
  await exec(
    conn,
    "UPDATE carts SET status = 'converted', discount_code = NULL, recovery_token_hash = NULL, active_user_key = NULL, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND status = 'active'",
    [order.cart_id],
  );
}

/** Stands for one exact state of the homepage draft: every save gives its sections new ids. */
export const draftMarkOf = (ids: string[]) => createHash("sha256").update([...ids].sort().join()).digest("hex").slice(0, 16);
