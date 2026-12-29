import type { Pool } from "mysql2/promise";
import { type DbContext } from "../rest/context";
import { TABLES } from "../schema";
import { fromDb, fromSqlDateTime, toSqlDateTime } from "../values";
import { all, int, one, requirePerm } from "./helpers";

/**
 * Reports for the owner/admin. All amounts are in paise. Days are India
 * time (UTC+05:30). Revenue is counted when payment is received (paid_at).
 */

const PAID = "('paid', 'partially_refunded', 'refunded', 'cod_collected')";
const IST = "INTERVAL 330 MINUTE";

function range(args: Record<string, unknown>): [string, string] {
  return [toSqlDateTime(args.p_from) ?? "1970-01-01 00:00:00.000", toSqlDateTime(args.p_to) ?? "2999-01-01 00:00:00.000"];
}

export async function report_summary(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const [from, to] = range(args);
  const paid = await one(
    pool,
    `SELECT COUNT(*) AS n, COALESCE(SUM(total_paise), 0) AS gross, COALESCE(SUM(discount_paise), 0) AS discounts,
            COALESCE(SUM(shipping_paise), 0) AS shipping, COALESCE(SUM(tax_paise), 0) AS tax, COALESCE(SUM(gift_card_paise), 0) AS gift_cards
       FROM orders WHERE paid_at >= ? AND paid_at < ? AND payment_status IN ${PAID}`,
    [from, to],
  );
  const goods = await one(
    pool,
    `SELECT COALESCE(SUM(oi.quantity), 0) AS units, COALESCE(SUM(oi.line_total_paise - oi.discount_paise), 0) AS goods,
            COALESCE(SUM(IF(oi.cost_paise IS NULL, 0, oi.line_total_paise - oi.discount_paise - oi.cost_paise * oi.quantity)), 0) AS profit,
            COALESCE(SUM(IF(oi.cost_paise IS NULL, oi.line_total_paise - oi.discount_paise, 0)), 0) AS without_cost
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.paid_at >= ? AND o.paid_at < ? AND o.payment_status IN ${PAID}`,
    [from, to],
  );
  const refunds = await one(pool, "SELECT COALESCE(SUM(amount_paise), 0) AS s FROM refunds WHERE created_at >= ? AND created_at < ? AND status <> 'failed'", [from, to]);
  const live = await one(
    pool,
    `SELECT
       SUM(status = 'placed' AND fulfillment_status IN ('unfulfilled', 'processing', 'packed', 'partially_shipped') AND payment_status IN ('paid', 'partially_refunded', 'cod_pending')) AS to_fulfil,
       SUM(status = 'pending_payment') AS awaiting,
       SUM(status = 'placed' AND payment_status = 'cod_pending') AS cod_n,
       COALESCE(SUM(IF(status = 'placed' AND payment_status = 'cod_pending', total_paise - gift_card_paise, 0)), 0) AS cod_paise,
       SUM(needs_attention = 1) AS attention
     FROM orders`,
  );
  const low = await one(pool, `SELECT COUNT(*) AS n FROM product_variants v JOIN products p ON p.id = v.product_id
      WHERE v.is_active = 1 AND v.track_stock = 1 AND p.status = 'published' AND v.stock <= v.low_stock_threshold`);
  const customers = await one(pool, "SELECT COUNT(*) AS n FROM profiles WHERE created_at >= ? AND created_at < ?", [from, to]);
  const n = (v: unknown) => Number(v ?? 0);
  return {
    paid_orders: n(paid?.n),
    gross_revenue_paise: n(paid?.gross),
    refunds_paise: n(refunds?.s),
    discounts_paise: n(paid?.discounts),
    shipping_collected_paise: n(paid?.shipping),
    tax_paise: n(paid?.tax),
    gift_cards_paise: n(paid?.gift_cards),
    units: n(goods?.units),
    goods_paise: n(goods?.goods),
    /** Only from products that have a cost price; the rest is in goods_without_cost_paise. */
    profit_paise: n(goods?.profit),
    goods_without_cost_paise: n(goods?.without_cost),
    orders_to_fulfil: n(live?.to_fulfil),
    awaiting_payment: n(live?.awaiting),
    cod_pending_orders: n(live?.cod_n),
    cod_pending_paise: n(live?.cod_paise),
    needs_attention: n(live?.attention),
    low_stock_variants: n(low?.n),
    new_customers: n(customers?.n),
  };
}

/** India date (YYYY-MM-DD) of a moment. */
function istDay(ms: number): string {
  return new Date(ms + 330 * 60_000).toISOString().slice(0, 10);
}

export async function report_daily_sales(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const [from, to] = range(args);
  const paid = await all(
    pool,
    `SELECT DATE_FORMAT(paid_at + ${IST}, '%Y-%m-%d') AS day, SUM(total_paise) AS revenue, COUNT(*) AS n
       FROM orders WHERE paid_at >= ? AND paid_at < ? AND payment_status IN ${PAID} GROUP BY day`,
    [from, to],
  );
  const refunds = await all(
    pool,
    `SELECT DATE_FORMAT(created_at + ${IST}, '%Y-%m-%d') AS day, SUM(amount_paise) AS refunded
       FROM refunds WHERE created_at >= ? AND created_at < ? AND status <> 'failed' GROUP BY day`,
    [from, to],
  );
  const paidByDay = new Map(paid.map((r) => [String(r.day), r]));
  const refundsByDay = new Map(refunds.map((r) => [String(r.day), Number(r.refunded)]));
  const start = Date.parse(`${from.replace(" ", "T")}Z`);
  const end = Date.parse(`${to.replace(" ", "T")}Z`) - 1000;
  const days: { day: string; revenue_paise: number; orders: number; refunds_paise: number }[] = [];
  const last = istDay(end);
  for (let day = istDay(start), guard = 0; day <= last && guard < 1000; guard++) {
    const p = paidByDay.get(day);
    days.push({ day, revenue_paise: Number(p?.revenue ?? 0), orders: Number(p?.n ?? 0), refunds_paise: refundsByDay.get(day) ?? 0 });
    day = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  }
  return days;
}

export async function report_product_sales(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const [from, to] = range(args);
  const rows = await all(
    pool,
    `SELECT oi.product_id, MAX(oi.title) AS title, MAX(oi.variant_title) AS variant_title, oi.sku, SUM(oi.quantity) AS units,
            SUM(oi.line_total_paise - oi.discount_paise) AS revenue_paise,
            SUM(IF(oi.cost_paise IS NULL, NULL, oi.line_total_paise - oi.discount_paise - oi.cost_paise * oi.quantity)) AS profit_paise,
            SUM(oi.returned_quantity) AS returned
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.paid_at >= ? AND o.paid_at < ? AND o.payment_status IN ${PAID}
      GROUP BY oi.product_id, oi.sku
      ORDER BY revenue_paise DESC`,
    [from, to],
  );
  return rows.map((r) => ({
    product_id: r.product_id,
    title: r.title,
    variant_title: r.variant_title ?? "",
    sku: r.sku,
    units: Number(r.units),
    revenue_paise: Number(r.revenue_paise),
    profit_paise: r.profit_paise === null ? null : Number(r.profit_paise),
    returned: Number(r.returned),
  }));
}

/** Sales per category (a sub-category counts towards its main category). */
export async function report_category_sales(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const [from, to] = range(args);
  const rows = await all(
    pool,
    `SELECT COALESCE(top.name, c.name, 'No category') AS label, SUM(oi.quantity) AS units, SUM(oi.line_total_paise - oi.discount_paise) AS revenue_paise
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN categories top ON top.id = c.parent_id
      WHERE o.paid_at >= ? AND o.paid_at < ? AND o.payment_status IN ${PAID}
      GROUP BY label ORDER BY revenue_paise DESC`,
    [from, to],
  );
  return rows.map((r) => ({ label: String(r.label), units: Number(r.units), revenue_paise: Number(r.revenue_paise) }));
}

export async function report_discount_usage(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const [from, to] = range(args);
  const rows = await all(
    pool,
    `SELECT d.id, d.title, d.code, COUNT(*) AS uses, SUM(u.amount_paise) AS discount_paise, SUM(o.total_paise) AS revenue_paise
       FROM discount_usages u JOIN discounts d ON d.id = u.discount_id JOIN orders o ON o.id = u.order_id
      WHERE u.status = 'used' AND o.placed_at >= ? AND o.placed_at < ?
      GROUP BY d.id, d.title, d.code ORDER BY uses DESC`,
    [from, to],
  );
  return rows.map((r) => ({ id: r.id, title: r.title, code: r.code ?? "", uses: Number(r.uses), discount_paise: Number(r.discount_paise), revenue_paise: Number(r.revenue_paise) }));
}

/** What the stock on the shelf is worth, and what is running out. */
export async function report_stock_value(ctx: DbContext, _args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const row = await one(
    pool,
    `SELECT COALESCE(SUM(IF(v.stock > 0, v.stock, 0)), 0) AS units, COALESCE(SUM(IF(v.stock > 0, v.stock * v.price_paise, 0)), 0) AS retail,
            COALESCE(SUM(IF(v.stock > 0 AND v.cost_paise IS NOT NULL, v.stock * v.cost_paise, 0)), 0) AS cost,
            SUM(v.stock <= 0) AS sold_out, SUM(v.stock > 0 AND v.stock <= v.low_stock_threshold) AS low
       FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.is_active = 1 AND v.track_stock = 1 AND p.status <> 'archived'`,
  );
  return { units: Number(row?.units ?? 0), retail_paise: Number(row?.retail ?? 0), cost_paise: Number(row?.cost ?? 0), sold_out: Number(row?.sold_out ?? 0), low: Number(row?.low ?? 0) };
}

const CUSTOMER_SORTS = {
  recent: "f.last_order_at IS NULL, f.last_order_at DESC, f.created_at DESC",
  spent: "f.spent DESC, f.last_order_at DESC",
  orders: "f.paid_orders DESC, f.spent DESC",
  newest: "f.created_at DESC",
  name: "f.full_name IS NULL, f.full_name ASC",
} as const;

const CUSTOMER_FILTERS = {
  all: "1 = 1",
  buyers: "f.paid_orders > 0",
  repeat: "f.paid_orders > 1",
  no_orders: "f.paid_orders = 0",
  registered: "f.is_registered = 1",
  guests: "f.is_registered = 0",
  subscribed: "f.marketing_consent = 1",
  abandoned: "f.open_basket = 1",
} as const;

/**
 * Paid sales grouped by payment method, state or city (shipping address).
 * Only fixed grouping expressions are used — never text from the request.
 */
export async function report_breakdown(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const [from, to] = range(args);
  const groups = {
    payment_method: "payment_method",
    state: "JSON_UNQUOTE(JSON_EXTRACT(shipping_address, '$.state'))",
    city: "CONCAT(JSON_UNQUOTE(JSON_EXTRACT(shipping_address, '$.city')), ', ', JSON_UNQUOTE(JSON_EXTRACT(shipping_address, '$.state')))",
  } as const;
  const by = Object.hasOwn(groups, String(args.p_by)) ? (String(args.p_by) as keyof typeof groups) : "payment_method";
  const rows = await all(
    pool,
    `SELECT ${groups[by]} AS label, COUNT(*) AS orders, COUNT(DISTINCT LOWER(email)) AS customers,
            SUM(total_paise) AS revenue_paise, SUM(refunded_paise) AS refunded_paise
       FROM orders WHERE paid_at >= ? AND paid_at < ? AND payment_status IN ${PAID}
      GROUP BY label ORDER BY revenue_paise DESC`,
    [from, to],
  );
  return rows.map((r) => ({
    label: String(r.label ?? "—"),
    orders: Number(r.orders),
    customers: Number(r.customers),
    revenue_paise: Number(r.revenue_paise),
    refunded_paise: Number(r.refunded_paise),
  }));
}

/** New vs returning customers among the period's paid orders (by email). */
export async function report_customer_mix(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const [from, to] = range(args);
  const rows = await all(
    pool,
    `SELECT IF(EXISTS (SELECT 1 FROM orders p WHERE LOWER(p.email) = LOWER(o.email) AND p.payment_status IN ${PAID} AND p.paid_at < ?), 'Returning', 'New') AS kind,
            COUNT(*) AS orders, COUNT(DISTINCT LOWER(o.email)) AS customers, SUM(o.total_paise) AS revenue_paise
       FROM orders o
      WHERE o.paid_at >= ? AND o.paid_at < ? AND o.payment_status IN ${PAID}
      GROUP BY kind ORDER BY kind`,
    [from, from, to],
  );
  return rows.map((r) => ({ kind: String(r.kind), orders: Number(r.orders), customers: Number(r.customers), revenue_paise: Number(r.revenue_paise) }));
}

/** Customers: registered accounts and guest checkouts, with spend totals. */
export async function admin_customers(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "customers.read");
  const search = String(args.p_search ?? "").trim();
  const like = `%${search}%`;
  const tag = String(args.p_tag ?? "").trim();
  const limit = Math.max(1, Math.min(int(args.p_limit) ?? 50, 200));
  const offset = Math.max(0, int(args.p_offset) ?? 0);
  // Only fixed, known SQL fragments are used for sorting and filtering.
  const sort = Object.hasOwn(CUSTOMER_SORTS, String(args.p_sort)) ? (String(args.p_sort) as keyof typeof CUSTOMER_SORTS) : "recent";
  const filter = Object.hasOwn(CUSTOMER_FILTERS, String(args.p_filter)) ? (String(args.p_filter) as keyof typeof CUSTOMER_FILTERS) : "all";
  const rows = await all(
    pool,
    `WITH guests AS (
       SELECT LOWER(o.email) AS email, o.customer_name AS full_name, o.phone, o.created_at, o.marketing_consent,
              ROW_NUMBER() OVER (PARTITION BY LOWER(o.email) ORDER BY o.created_at DESC) AS rn
         FROM orders o
        WHERE NOT EXISTS (SELECT 1 FROM profiles p2 WHERE LOWER(p2.email) = LOWER(o.email))
     ),
     people AS (
       SELECT LOWER(p.email) AS email, p.full_name, p.phone, p.id AS user_id, 1 AS is_registered, p.created_at, p.marketing_consent
         FROM profiles p WHERE p.email IS NOT NULL
       UNION ALL
       SELECT email, full_name, phone, NULL, 0, created_at, marketing_consent FROM guests WHERE rn = 1
     ),
     stats AS (
       SELECT LOWER(o.email) AS email,
              SUM(o.status IN ('placed', 'cancelled')) AS orders_count,
              SUM(o.payment_status IN ${PAID}) AS paid_orders,
              COALESCE(SUM(IF(o.payment_status IN ${PAID}, o.total_paise - o.refunded_paise, 0)), 0) AS spent,
              MAX(o.created_at) AS last_order_at
         FROM orders o GROUP BY LOWER(o.email)
     ),
     filtered AS (
       SELECT pe.email, pe.full_name, pe.phone, pe.user_id, pe.is_registered, pe.created_at, pe.marketing_consent,
              COALESCE(s.orders_count, 0) AS orders_count, COALESCE(s.paid_orders, 0) AS paid_orders,
              COALESCE(s.spent, 0) AS spent, s.last_order_at, m.tags,
              EXISTS (SELECT 1 FROM carts c JOIN cart_items ci ON ci.cart_id = c.id
                       WHERE c.status = 'active' AND c.stage = 'checkout' AND (LOWER(c.email) = pe.email OR (pe.user_id IS NOT NULL AND c.user_id = pe.user_id))) AS open_basket
         FROM people pe LEFT JOIN stats s ON s.email = pe.email LEFT JOIN customers_meta m ON m.email = pe.email
        WHERE (? = '' OR pe.email LIKE ? OR pe.full_name LIKE ? OR pe.phone LIKE ?)
          AND (? = '' OR JSON_CONTAINS(COALESCE(m.tags, '[]'), JSON_QUOTE(?)))
     )
     SELECT f.*, COUNT(*) OVER () AS total_count
       FROM filtered f
      WHERE ${CUSTOMER_FILTERS[filter]}
      ORDER BY ${CUSTOMER_SORTS[sort]}
      LIMIT ? OFFSET ?`,
    [search, like, like, like, tag, tag, limit, offset],
  );
  return rows.map((r) => ({
    email: r.email,
    full_name: r.full_name ?? null,
    phone: r.phone ?? null,
    user_id: r.user_id ?? null,
    is_registered: Number(r.is_registered) === 1,
    orders_count: Number(r.orders_count),
    paid_orders: Number(r.paid_orders),
    total_spent_paise: Number(r.spent),
    last_order_at: fromSqlDateTime(r.last_order_at),
    created_at: fromSqlDateTime(r.created_at),
    marketing_consent: Number(r.marketing_consent) === 1,
    tags: (fromDb(TABLES.customers_meta!.columns.tags!, r.tags) as string[] | null) ?? [],
    total_count: Number(r.total_count),
  }));
}
