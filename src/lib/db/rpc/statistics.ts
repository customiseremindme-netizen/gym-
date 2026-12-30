import type { Pool } from "mysql2/promise";
import { type DbContext } from "../rest/context";
import { all, exec, int, left, one, requirePerm, requireService, str, todayIst } from "./helpers";

/**
 * The shop's own visitor statistics: no cookies from other companies, no IP
 * addresses stored. A visitor is an anonymous daily code.
 */

export async function track_visit(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const visitor = String(args.p_visitor ?? "");
  if (!/^[0-9a-f]{16,32}$/.test(visitor)) return null;
  const day = todayIst();
  const step = String(args.p_step ?? "view");
  const flags = {
    viewed_product: step === "product",
    added_to_cart: step === "cart",
    reached_checkout: step === "checkout",
    ordered: step === "order",
  };
  const isView = !["cart", "order"].includes(step);
  await exec(
    pool,
    `INSERT INTO visits (day, visitor, source, device, landing_path, campaign, page_views, viewed_product, added_to_cart, reached_checkout, ordered, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE page_views = page_views + VALUES(page_views), viewed_product = GREATEST(viewed_product, VALUES(viewed_product)),
       added_to_cart = GREATEST(added_to_cart, VALUES(added_to_cart)), reached_checkout = GREATEST(reached_checkout, VALUES(reached_checkout)),
       ordered = GREATEST(ordered, VALUES(ordered)), last_seen_at = UTC_TIMESTAMP(3)`,
    [
      day,
      visitor,
      left(args.p_source, 40) || "Direct",
      ["mobile", "tablet", "desktop"].includes(String(args.p_device)) ? args.p_device : "mobile",
      left(str(args.p_path), 200),
      left(str(args.p_campaign), 80),
      isView ? 1 : 0,
      flags.viewed_product,
      flags.added_to_cart,
      flags.reached_checkout,
      flags.ordered,
    ],
  );
  const path = left(str(args.p_path), 160);
  if (isView && path) await exec(pool, "INSERT INTO page_views (day, path, views) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE views = views + 1", [day, path]);
  return null;
}

export async function log_search(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requireService(ctx);
  const term = String(args.p_term ?? "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 80);
  if (term.length < 2) return null;
  await exec(
    pool,
    "INSERT INTO search_terms (day, term, searches, results) VALUES (?, ?, 1, ?) ON DUPLICATE KEY UPDATE searches = searches + 1, results = VALUES(results)",
    [todayIst(), term, int(args.p_results) ?? 0],
  );
  return null;
}

const day = (v: unknown, fallback: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : fallback);

/** Visitors between two days (inclusive, India time): totals, per day, and by source, device and page. */
export async function report_visits(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const from = day(args.p_from_day, todayIst());
  const to = day(args.p_to_day, todayIst());
  const n = (v: unknown) => Number(v ?? 0);
  const [totals, days, sources, devices, landing, pages, terms] = await Promise.all([
    one(
      pool,
      `SELECT COUNT(*) AS sessions, COALESCE(SUM(page_views), 0) AS views, COALESCE(SUM(viewed_product), 0) AS product, COALESCE(SUM(added_to_cart), 0) AS cart,
              COALESCE(SUM(reached_checkout), 0) AS checkout, COALESCE(SUM(ordered), 0) AS ordered
         FROM visits WHERE day BETWEEN ? AND ?`,
      [from, to],
    ),
    all(pool, "SELECT day, COUNT(*) AS sessions, SUM(ordered) AS ordered FROM visits WHERE day BETWEEN ? AND ? GROUP BY day", [from, to]),
    all(pool, "SELECT source AS label, COUNT(*) AS sessions, SUM(ordered) AS ordered FROM visits WHERE day BETWEEN ? AND ? GROUP BY source ORDER BY sessions DESC LIMIT 50", [from, to]),
    all(pool, "SELECT device AS label, COUNT(*) AS sessions, SUM(ordered) AS ordered FROM visits WHERE day BETWEEN ? AND ? GROUP BY device ORDER BY sessions DESC", [from, to]),
    all(
      pool,
      "SELECT landing_path AS label, COUNT(*) AS sessions, SUM(ordered) AS ordered FROM visits WHERE day BETWEEN ? AND ? AND landing_path IS NOT NULL GROUP BY landing_path ORDER BY sessions DESC LIMIT 100",
      [from, to],
    ),
    all(pool, "SELECT path AS label, SUM(views) AS views FROM page_views WHERE day BETWEEN ? AND ? GROUP BY path ORDER BY views DESC LIMIT 100", [from, to]),
    all(
      pool,
      "SELECT term AS label, SUM(searches) AS searches, MIN(results) AS results FROM search_terms WHERE day BETWEEN ? AND ? GROUP BY term ORDER BY searches DESC LIMIT 200",
      [from, to],
    ),
  ]);
  const byDay = new Map(days.map((d) => [String(d.day), d]));
  const series: { day: string; sessions: number; ordered: number }[] = [];
  for (let d = from, guard = 0; d <= to && guard < 1000; guard++) {
    series.push({ day: d, sessions: n(byDay.get(d)?.sessions), ordered: n(byDay.get(d)?.ordered) });
    d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  }
  const rows = (list: Record<string, unknown>[]) => list.map((r) => ({ label: String(r.label ?? "Unknown"), sessions: n(r.sessions), ordered: n(r.ordered) }));
  return {
    sessions: n(totals?.sessions),
    page_views: n(totals?.views),
    viewed_product: n(totals?.product),
    added_to_cart: n(totals?.cart),
    reached_checkout: n(totals?.checkout),
    ordered: n(totals?.ordered),
    days: series,
    sources: rows(sources),
    devices: rows(devices),
    landing: rows(landing),
    pages: pages.map((r) => ({ label: String(r.label), views: n(r.views) })),
    searches: terms.map((r) => ({ label: String(r.label), searches: n(r.searches), results: n(r.results) })),
  };
}

/** What is happening right now (last 5 minutes and today). */
export async function report_live(ctx: DbContext, _args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "reports.view");
  const today = todayIst();
  const n = (v: unknown) => Number(v ?? 0);
  const [now, todayRow, minutes, orders, carts, sources] = await Promise.all([
    one(
      pool,
      `SELECT COUNT(*) AS visitors, COALESCE(SUM(added_to_cart AND NOT ordered), 0) AS cart, COALESCE(SUM(reached_checkout AND NOT ordered), 0) AS checkout
         FROM visits WHERE last_seen_at >= UTC_TIMESTAMP(3) - INTERVAL 5 MINUTE`,
    ),
    one(pool, "SELECT COUNT(*) AS sessions, COALESCE(SUM(page_views), 0) AS views, COALESCE(SUM(ordered), 0) AS ordered FROM visits WHERE day = ?", [today]),
    all(
      pool,
      `SELECT TIMESTAMPDIFF(MINUTE, last_seen_at, UTC_TIMESTAMP(3)) AS ago, COUNT(*) AS visitors FROM visits
        WHERE last_seen_at >= UTC_TIMESTAMP(3) - INTERVAL 30 MINUTE GROUP BY ago`,
    ),
    all(
      pool,
      `SELECT id, order_number, total_paise, payment_status, placed_at, JSON_UNQUOTE(JSON_EXTRACT(shipping_address, '$.city')) AS city
         FROM orders WHERE status = 'placed' AND placed_at >= UTC_TIMESTAMP(3) - INTERVAL 1 DAY ORDER BY placed_at DESC LIMIT 8`,
    ),
    one(pool, "SELECT COUNT(DISTINCT c.id) AS n FROM carts c JOIN cart_items i ON i.cart_id = c.id WHERE c.status = 'active' AND c.updated_at >= UTC_TIMESTAMP(3) - INTERVAL 30 MINUTE"),
    all(pool, "SELECT source AS label, COUNT(*) AS sessions FROM visits WHERE day = ? GROUP BY source ORDER BY sessions DESC LIMIT 6", [today]),
  ]);
  const sales = await one(
    pool,
    "SELECT COUNT(*) AS n, COALESCE(SUM(total_paise), 0) AS s FROM orders WHERE status = 'placed' AND DATE_FORMAT(placed_at + INTERVAL 330 MINUTE, '%Y-%m-%d') = ?",
    [today],
  );
  const perMinute = new Map(minutes.map((m) => [n(m.ago), n(m.visitors)]));
  return {
    visitors_now: n(now?.visitors),
    with_basket: n(now?.cart),
    checking_out: n(now?.checkout),
    open_baskets: n(carts?.n),
    sessions_today: n(todayRow?.sessions),
    views_today: n(todayRow?.views),
    orders_today: n(sales?.n),
    sales_today_paise: n(sales?.s),
    per_minute: Array.from({ length: 30 }, (_, i) => perMinute.get(29 - i) ?? 0),
    sources: sources.map((s) => ({ label: String(s.label), sessions: n(s.sessions) })),
    orders: orders.map((o) => ({
      id: String(o.id),
      order_number: String(o.order_number),
      total_paise: n(o.total_paise),
      payment_status: String(o.payment_status),
      city: String(o.city ?? ""),
      placed_at: `${String(o.placed_at).replace(" ", "T")}Z`,
    })),
  };
}

