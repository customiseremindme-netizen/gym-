import "server-only";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one, todayIst } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import { fromSqlDateTime } from "@/lib/db/values";
import { like, pageOf, param, type SearchParams } from "./params";

export type GiftCardState = "active" | "used" | "expired" | "disabled";
export type GiftCardRow = Pick<Tables<"gift_cards">, "id" | "last4" | "initial_paise" | "balance_paise" | "expires_on" | "recipient_name" | "recipient_email" | "note" | "created_at"> & { state: GiftCardState };

const STATE = "CASE WHEN g.status = 'disabled' THEN 'disabled' WHEN g.balance_paise = 0 THEN 'used' WHEN g.expires_on IS NOT NULL AND g.expires_on < ? THEN 'expired' ELSE 'active' END";

export const GIFT_CARD_SORTS = [
  { value: "new", label: "Newest first" },
  { value: "old", label: "Oldest first" },
  { value: "balance-high", label: "Money left, most first" },
  { value: "balance-low", label: "Money left, least first" },
  { value: "expires", label: "Expires, soonest first" },
];
const SORT_SQL: Record<string, string> = {
  new: "g.created_at DESC",
  old: "g.created_at",
  "balance-high": "g.balance_paise DESC, g.created_at DESC",
  "balance-low": "g.balance_paise, g.created_at DESC",
  expires: "g.expires_on IS NULL, g.expires_on, g.created_at DESC",
};

export async function loadGiftCards(params: SearchParams) {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params);
  const today = todayIst();
  const where = ["1 = 1"];
  const values: unknown[] = [];
  const view = param(params, "view");
  if (["active", "used", "expired", "disabled"].includes(view)) {
    where.push(`${STATE} = ?`);
    values.push(today, view);
  }
  const q = param(params, "q");
  if (q) {
    // People paste the whole code; only its last four characters are known here.
    const end = q.replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase();
    where.push("(g.recipient_name LIKE ? OR g.recipient_email LIKE ? OR g.note LIKE ? OR g.last4 = ?)");
    values.push(like(q), like(q), like(q), end);
  }
  const from = `FROM gift_cards g WHERE ${where.join(" AND ")}`;
  const [rows, count, sums] = await Promise.all([
    all(pool, `SELECT g.id, g.last4, g.initial_paise, g.balance_paise, g.expires_on, g.recipient_name, g.recipient_email, g.note, g.created_at, ${STATE} AS state ${from} ORDER BY ${SORT_SQL[param(params, "sort")] ?? SORT_SQL.new}, g.id LIMIT ? OFFSET ?`, [today, ...values, size, offset]),
    one(pool, `SELECT COUNT(*) AS n ${from}`, values),
    one(pool, `SELECT COUNT(*) AS n, COALESCE(SUM(x.state = 'active'), 0) AS active, COALESCE(SUM(IF(x.state = 'active', x.balance_paise, 0)), 0) AS open FROM (SELECT g.balance_paise, ${STATE} AS state FROM gift_cards g) x`, [today]),
  ]);
  return {
    rows: rows.map((r) => ({ ...decode<Omit<GiftCardRow, "state">>("gift_cards", r)!, state: String(r.state) as GiftCardState })),
    total: Number(count?.n ?? 0),
    page,
    size,
    any: Number(sums?.n ?? 0),
    active: Number(sums?.active ?? 0),
    /** Money customers can still spend. */
    openPaise: Number(sums?.open ?? 0),
  };
}

export async function loadGiftCard(id: string) {
  const pool = await getReadyPool();
  const [row, lines] = await Promise.all([
    one(pool, `SELECT g.*, ${STATE} AS state, COALESCE(u.full_name, u.email) AS made_by FROM gift_cards g LEFT JOIN profiles u ON u.id = g.created_by WHERE g.id = ?`, [todayIst(), id]),
    all(
      pool,
      `SELECT t.id, t.amount_paise, t.balance_after_paise, t.reason, t.created_at, o.id AS order_id, o.order_number, COALESCE(u.full_name, u.email) AS by_name
         FROM gift_card_transactions t LEFT JOIN orders o ON o.id = t.order_id LEFT JOIN profiles u ON u.id = t.actor_id WHERE t.gift_card_id = ? ORDER BY t.id DESC LIMIT 200`,
      [id],
    ),
  ]);
  if (!row) return null;
  return {
    ...decode<Tables<"gift_cards">>("gift_cards", row)!,
    state: String(row.state) as GiftCardState,
    madeBy: row.made_by ? String(row.made_by) : null,
    lines: lines.map((l) => ({
      id: Number(l.id),
      paise: Number(l.amount_paise),
      after: Number(l.balance_after_paise),
      reason: String(l.reason),
      at: fromSqlDateTime(String(l.created_at)) ?? "",
      order: l.order_id ? { id: String(l.order_id), number: String(l.order_number) } : null,
      by: l.by_name ? String(l.by_name) : null,
    })),
  };
}
