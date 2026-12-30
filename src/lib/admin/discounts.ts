import "server-only";
import { discountToDraft, type DiscountDraft, type DiscountState } from "@/lib/commerce/discount-draft";
import { describeDiscount } from "@/lib/commerce/discounts";
import type { Tables } from "@/lib/db/database.types";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one } from "@/lib/db/rpc/helpers";
import { fromSqlDateTime } from "@/lib/db/values";
import { todayIST } from "./date-range";
import { like, pageOf, param, type SearchParams } from "./params";
import { pick } from "./pick";
import type { PickItem } from "./pick-types";

/** Orders that hold or have used a discount. */
const USED = "(SELECT COUNT(*) FROM discount_usages u WHERE u.discount_id = d.id AND u.status IN ('reserved', 'used'))";
const STATE = `CASE WHEN d.is_active = 0 THEN 'off'
  WHEN d.ends_at IS NOT NULL AND d.ends_at <= UTC_TIMESTAMP(3) THEN 'ended'
  WHEN d.starts_at IS NOT NULL AND d.starts_at > UTC_TIMESTAMP(3) THEN 'planned'
  WHEN d.usage_limit IS NOT NULL AND ${USED} >= d.usage_limit THEN 'full'
  ELSE 'on' END`;

export const DISCOUNT_SORTS = [
  { value: "new", label: "Newest first" },
  { value: "old", label: "Oldest first" },
  { value: "used", label: "Used most" },
  { value: "used-low", label: "Used least" },
  { value: "name", label: "Name, A to Z" },
  { value: "name-za", label: "Name, Z to A" },
  { value: "ends", label: "Ends soonest" },
];
const SORT_SQL: Record<string, string> = {
  new: "d.created_at DESC",
  old: "d.created_at",
  used: "used DESC, d.created_at DESC",
  "used-low": "used, d.created_at DESC",
  name: "COALESCE(d.code, d.title)",
  "name-za": "COALESCE(d.code, d.title) DESC",
  ends: "d.ends_at IS NULL, d.ends_at",
};

export type DiscountListRow = { id: string; title: string; code: string | null; what: string; state: DiscountState; used: number; limit: number | null; givenPaise: number; startsAt: string | null; endsAt: string | null; shown: boolean };

export async function loadDiscounts(params: SearchParams) {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params);
  const where = ["1 = 1"];
  const values: unknown[] = [];
  const view = param(params, "view");
  if (view === "on") where.push(`${STATE} = 'on'`);
  else if (view === "planned") where.push(`${STATE} = 'planned'`);
  else if (view === "past") where.push(`${STATE} IN ('ended', 'full', 'off')`);
  const method = param(params, "method");
  if (method === "code" || method === "automatic") {
    where.push("d.method = ?");
    values.push(method);
  }
  const type = param(params, "type");
  if (type === "money") where.push("d.type IN ('percent', 'fixed')");
  else if (type === "buy") where.push("d.type = 'buy_x_get_y'");
  else if (type === "shipping") where.push("d.type = 'free_shipping'");
  const q = param(params, "q");
  if (q) {
    where.push("(d.code LIKE ? OR d.title LIKE ?)");
    values.push(like(q), like(q));
  }
  const from = `FROM discounts d WHERE ${where.join(" AND ")}`;
  const [rows, count, any] = await Promise.all([
    all(
      pool,
      `SELECT d.*, ${STATE} AS state, ${USED} AS used, (SELECT COALESCE(SUM(u.amount_paise), 0) FROM discount_usages u WHERE u.discount_id = d.id AND u.status = 'used') AS given
       ${from} ORDER BY ${SORT_SQL[param(params, "sort")] ?? SORT_SQL.new}, d.id LIMIT ? OFFSET ?`,
      [...values, size, offset],
    ),
    one(pool, `SELECT COUNT(*) AS n ${from}`, values),
    one(pool, "SELECT COUNT(*) AS n FROM discounts"),
  ]);
  return {
    rows: rows.map((r): DiscountListRow => {
      const d = decode<Tables<"discounts">>("discounts", r)!;
      return { id: d.id, title: d.title, code: d.method === "code" ? d.code : null, what: describeDiscount(d), state: String(r.state) as DiscountState, used: Number(r.used), limit: d.usage_limit, givenPaise: Number(r.given), startsAt: d.starts_at, endsAt: d.ends_at, shown: d.show_on_site };
    }),
    total: Number(count?.n ?? 0),
    any: Number(any?.n ?? 0),
    page,
    size,
  };
}

export type DiscountFull = { id: string; state: DiscountState; draft: DiscountDraft; stats: { orders: number; givenPaise: number; salesPaise: number; last: string | null } };

export async function loadDiscount(id: string): Promise<DiscountFull | null> {
  const pool = await getReadyPool();
  const [row, sums] = await Promise.all([
    one(pool, `SELECT d.*, ${STATE} AS state FROM discounts d WHERE d.id = ?`, [id]),
    one(
      pool,
      `SELECT COUNT(*) AS n, COALESCE(SUM(u.amount_paise), 0) AS given, COALESCE(SUM(o.total_paise), 0) AS sales, MAX(o.placed_at) AS last
         FROM discount_usages u JOIN orders o ON o.id = u.order_id WHERE u.discount_id = ? AND u.status = 'used'`,
      [id],
    ),
  ]);
  const d = decode<Tables<"discounts">>("discounts", row);
  if (!d) return null;
  return {
    id: d.id,
    state: String(row!.state) as DiscountState,
    draft: discountToDraft(d, todayIST()),
    stats: { orders: Number(sums?.n ?? 0), givenPaise: Number(sums?.given ?? 0), salesPaise: Number(sums?.sales ?? 0), last: sums?.last ? fromSqlDateTime(String(sums.last)) : null },
  };
}

/** Names and pictures of what a discount is for, so the form can show them at once. */
export async function pickedFor(draft: DiscountDraft): Promise<Record<"products" | "categories" | "collections", PickItem[]>> {
  const load = (kind: "products" | "categories" | "collections") => (draft[kind].length ? pick(kind, { ids: draft[kind] }) : []);
  const [products, categories, collections] = await Promise.all([load("products"), load("categories"), load("collections")]);
  return { products, categories, collections };
}
