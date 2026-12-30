import "server-only";
import type { Permission } from "@/lib/auth/permissions";
import { B2B_STATUSES } from "@/lib/b2b/options";
import { getUserDb } from "@/lib/db/client";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import { fromSqlDateTime } from "@/lib/db/values";
import { hasEmail } from "@/lib/orders/contact";
import { reviewMediaUrl } from "@/lib/reviews/media";
import { addressLines, toPickAddress } from "./address";
import { like, oneOf, pageOf, param, type SearchParams } from "./params";

export const CUSTOMER_SORTS = [
  { value: "recent", label: "Last order, newest first" },
  { value: "spent", label: "Most spent" },
  { value: "orders", label: "Most orders" },
  { value: "newest", label: "Newest customers" },
  { value: "name", label: "Name, A to Z" },
];

const marks = (list: readonly unknown[]) => list.map(() => "?").join(", ");

/** The arguments of the customer list, from the page address. Shared with the export. */
export const customerFilter = (params: SearchParams) => ({
  p_search: param(params, "q", 80),
  p_filter: param(params, "view", 20) || "all",
  p_account: param(params, "account", 20) || "all",
  p_sort: param(params, "sort", 20) || "recent",
  p_tag: param(params, "tag", 40),
});

/** Where each customer had their last order sent, for example "Chennai, Tamil Nadu". */
export async function placesOf(emails: string[]): Promise<Map<string, string>> {
  if (emails.length === 0) return new Map();
  const rows = await all(
    await getReadyPool(),
    `SELECT email, city, state FROM (
       SELECT LOWER(email) AS email, JSON_UNQUOTE(JSON_EXTRACT(shipping_address, '$.city')) AS city, JSON_UNQUOTE(JSON_EXTRACT(shipping_address, '$.state')) AS state,
              ROW_NUMBER() OVER (PARTITION BY LOWER(email) ORDER BY created_at DESC) AS rn
         FROM orders WHERE LOWER(email) IN (${marks(emails)})
     ) x WHERE rn = 1`,
    emails,
  );
  return new Map(rows.map((r) => [String(r.email), [r.city, r.state].filter((v) => v && v !== "null").join(", ")]));
}

export async function loadCustomers(params: SearchParams) {
  const db = (await getUserDb())!;
  const { page, size } = pageOf(params, 50);
  const { data, error } = await db.rpc("admin_customers", { ...customerFilter(params), p_limit: size, p_offset: (page - 1) * size });
  if (error) throw error;
  const rows = data ?? [];
  const places = await placesOf(rows.map((r) => r.email));
  return { rows: rows.map((r) => ({ ...r, place: places.get(r.email) ?? "" })), total: rows[0]?.total_count ?? 0, page, size };
}

export async function knownCustomerTags(): Promise<string[]> {
  const rows = await all(await getReadyPool(), "SELECT DISTINCT t.tag FROM customers_meta m, JSON_TABLE(m.tags, '$[*]' COLUMNS (tag VARCHAR(60) PATH '$')) t WHERE t.tag IS NOT NULL ORDER BY t.tag LIMIT 200");
  return rows.map((r) => String(r.tag));
}

export async function hasCustomers(): Promise<boolean> {
  return !!(await one(await getReadyPool(), "SELECT 1 AS x FROM orders UNION ALL SELECT 1 FROM profiles LIMIT 1"));
}

/** Everything known about one customer. Null when nobody with this address was ever here. */
export async function loadCustomer(key: string, can: ReadonlySet<Permission>) {
  const email = key.trim().toLowerCase();
  const pool = await getReadyPool();
  const [profileRow, totals, orderRows, metaRow, subscriberRow, messages, enquiries] = await Promise.all([
    one(pool, "SELECT p.*, u.last_sign_in_at, u.email_confirmed_at, s.role FROM profiles p JOIN auth_users u ON u.id = p.id LEFT JOIN staff_members s ON s.user_id = p.id WHERE p.email = ?", [email]),
    one(
      pool,
      `SELECT COUNT(*) AS n, COALESCE(SUM(total_paise - refunded_paise), 0) AS spent, MAX(placed_at) AS last_at, MIN(created_at) AS first_at
         FROM orders o WHERE email = ? AND status = 'placed' AND NOT (payment_status = 'cod_pending' AND fulfillment_status = 'returned')`,
      [email],
    ),
    all(
      pool,
      `SELECT o.*, (SELECT COALESCE(SUM(i.quantity), 0) FROM order_items i WHERE i.order_id = o.id) AS pieces, COUNT(*) OVER () AS total_rows
         FROM orders o WHERE email = ? ORDER BY COALESCE(placed_at, created_at) DESC LIMIT 8`,
      [email],
    ),
    one(pool, "SELECT * FROM customers_meta WHERE email = ?", [email]),
    one(pool, "SELECT * FROM subscribers WHERE email = ?", [email]),
    all(pool, "SELECT id, subject, message, status, created_at FROM contact_messages WHERE email = ? ORDER BY created_at DESC LIMIT 5", [email]),
    all(pool, "SELECT id, business_name, status, created_at FROM b2b_enquiries WHERE email = ? ORDER BY created_at DESC LIMIT 5", [email]),
  ]);
  if (!profileRow && orderRows.length === 0 && !subscriberRow && messages.length === 0 && enquiries.length === 0) return null;
  const profile = profileRow ? decode<Tables<"profiles">>("profiles", profileRow)! : null;
  const orders = orderRows.map((r) => ({ ...decode<Tables<"orders">>("orders", r)!, pieces: Number(r.pieces) }));
  const user = profile?.id ?? null;
  const [saved, usual, basket, reviews, gifts] = await Promise.all([
    user ? all(pool, "SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC LIMIT 6", [user]) : [],
    all(
      pool,
      `SELECT i.product_id, MAX(i.title) AS title, COUNT(DISTINCT i.order_id) AS times, SUM(i.quantity) AS pieces, (SELECT url FROM product_images g WHERE g.product_id = i.product_id AND g.variant_id IS NULL ORDER BY g.sort_order LIMIT 1) AS image
         FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.email = ? AND o.status = 'placed' AND i.product_id IS NOT NULL
        GROUP BY i.product_id ORDER BY times DESC, pieces DESC, title LIMIT 5`,
      [email],
    ),
    all(
      pool,
      `SELECT c.id, c.stage, c.updated_at, ci.quantity, p.title, v.title AS pack FROM carts c JOIN cart_items ci ON ci.cart_id = c.id JOIN product_variants v ON v.id = ci.variant_id JOIN products p ON p.id = v.product_id
        WHERE c.status = 'active' AND (c.email = ? ${user ? "OR c.user_id = ?" : ""}) ORDER BY c.updated_at DESC, p.title LIMIT 20`,
      user ? [email, user] : [email],
    ),
    user && can.has("reviews.moderate") ? all(pool, "SELECT r.id, r.rating, r.status, r.created_at, p.title FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.user_id = ? ORDER BY r.created_at DESC LIMIT 5", [user]) : [],
    can.has("giftcards.write") ? all(pool, "SELECT id, last4, balance_paise, status, expires_on FROM gift_cards WHERE recipient_email = ? ORDER BY created_at DESC LIMIT 5", [email]) : [],
  ]);

  // Saved addresses first, then the ones used in orders, without repeats.
  const addresses = new Map<string, { lines: string[]; phone: string; note: string }>();
  for (const a of [...saved.map((r) => ({ from: toPickAddress(decode("addresses", r)), note: Number(r.is_default) ? "Default" : "Saved" })), ...orders.map((o) => ({ from: toPickAddress(o.shipping_address), note: `Used for ${o.order_number}` }))]) {
    if (!a.from.line1) continue;
    const lines = addressLines(a.from);
    const same = lines.join("|").toLowerCase().replace(/[^a-z0-9|]/g, "");
    if (!addresses.has(same)) addresses.set(same, { lines, phone: a.from.phone, note: a.note });
  }
  const meta = metaRow ? decode<Tables<"customers_meta">>("customers_meta", metaRow)! : null;
  const last = orders[0];
  const count = Number(totals?.n ?? 0);
  const spent = Number(totals?.spent ?? 0);
  const cartId = basket[0]?.id;
  return {
    email,
    mail: hasEmail(email) ? email : null,
    name: profile?.full_name || last?.customer_name || "",
    phone: profile?.phone || last?.phone || null,
    since: profile?.created_at ?? fromSqlDateTime(totals?.first_at ?? null) ?? last?.created_at ?? null,
    account: profile ? { created: profile.created_at, lastSignIn: fromSqlDateTime(profileRow!.last_sign_in_at), confirmed: !!profileRow!.email_confirmed_at, staff: !!profileRow!.role } : null,
    stats: { count, spent, average: count ? Math.round(spent / count) : 0, last: fromSqlDateTime(totals?.last_at ?? null) },
    orders,
    ordersInAll: Number(orderRows[0]?.total_rows ?? 0),
    addresses: [...addresses.values()].slice(0, 4),
    usual: usual.map((r) => ({ id: String(r.product_id), title: String(r.title), image: r.image ? String(r.image) : null, times: Number(r.times), pieces: Number(r.pieces) })),
    basket: cartId
      ? { at: fromSqlDateTime(basket[0]!.updated_at)!, checkout: basket[0]!.stage === "checkout", items: basket.filter((b) => b.id === cartId).map((b) => ({ quantity: Number(b.quantity), title: String(b.title), pack: String(b.pack) })) }
      : null,
    subscriber: subscriberRow ? decode<Tables<"subscribers">>("subscribers", subscriberRow)! : null,
    messages: messages.map((m) => ({ id: String(m.id), text: String(m.subject || m.message), isNew: m.status === "new", at: fromSqlDateTime(m.created_at)! })),
    enquiries: enquiries.map((e) => ({ id: String(e.id), business: String(e.business_name), status: String(e.status), at: fromSqlDateTime(e.created_at)! })),
    reviews: reviews.map((r) => ({ id: String(r.id), rating: Number(r.rating), status: String(r.status), product: String(r.title), at: fromSqlDateTime(r.created_at)! })),
    gifts: gifts.map((g) => ({ id: String(g.id), last4: String(g.last4), balance: Number(g.balance_paise), active: g.status === "active" })),
    note: meta?.note ?? "",
    tags: (meta?.tags as string[] | null) ?? [],
  };
}
export type CustomerFull = NonNullable<Awaited<ReturnType<typeof loadCustomer>>>;

/** Which of these addresses belong to people who ordered or have an account. */
export async function knownCustomers(emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set();
  const rows = await all(await getReadyPool(), `SELECT LOWER(email) AS email FROM orders WHERE email IN (${marks(emails)}) UNION SELECT LOWER(email) FROM profiles WHERE email IN (${marks(emails)})`, [...emails, ...emails]);
  return new Set(rows.map((r) => String(r.email)));
}

// ------------------------------------------------------------------ messages
const MESSAGE_VIEWS = { "": "status <> 'archived'", new: "status = 'new'", unanswered: "status <> 'archived' AND replied_at IS NULL", archived: "status = 'archived'" } as const;

export async function loadMessages(params: SearchParams) {
  const pool = await getReadyPool();
  const view = oneOf(params, "view", Object.keys(MESSAGE_VIEWS) as (keyof typeof MESSAGE_VIEWS)[], "");
  const q = param(params, "q", 80);
  const { page, size } = pageOf(params, 30);
  const where = `${MESSAGE_VIEWS[view]}${q ? " AND (name LIKE ? OR email LIKE ? OR phone LIKE ? OR subject LIKE ? OR message LIKE ?)" : ""}`;
  const values = q ? Array(5).fill(like(q)) : [];
  const id = param(params, "id", 36);
  const [rows, count, fresh, open] = await Promise.all([
    all(pool, `SELECT * FROM contact_messages WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...values, size, (page - 1) * size]),
    one(pool, `SELECT COUNT(*) AS n, (SELECT COUNT(*) FROM contact_messages) AS any_n FROM contact_messages WHERE ${where}`, values),
    one(pool, "SELECT COUNT(*) AS n FROM contact_messages WHERE status = 'new'"),
    id ? one(pool, "SELECT m.*, (SELECT full_name FROM profiles p WHERE p.id = m.replied_by) AS by_name FROM contact_messages m WHERE m.id = ?", [id]) : null,
  ]);
  const read = (r: (typeof rows)[number]) => decode<Tables<"contact_messages">>("contact_messages", r)!;
  return {
    rows: rows.map(read),
    selected: open ? { ...read(open), byName: open.by_name ? String(open.by_name) : null, isCustomer: (await knownCustomers([String(open.email).toLowerCase()])).size > 0 } : null,
    total: Number(count?.n ?? 0),
    any: Number(count?.any_n ?? 0),
    fresh: Number(fresh?.n ?? 0),
    page,
    size,
  };
}

// ----------------------------------------------------------------- wholesale
export async function loadEnquiries(params: SearchParams) {
  const pool = await getReadyPool();
  const view = oneOf(params, "view", ["", ...B2B_STATUSES.map((s) => s.value)], "");
  const q = param(params, "q", 80);
  const { page, size } = pageOf(params, 30);
  const where = `${view ? "status = ?" : "status IN ('new', 'contacted', 'quoted')"}${q ? " AND (business_name LIKE ? OR contact_name LIKE ? OR email LIKE ? OR phone LIKE ? OR city LIKE ?)" : ""}`;
  const values = [...(view ? [view] : []), ...(q ? Array(5).fill(like(q)) : [])];
  const id = param(params, "id", 36);
  const [rows, count, fresh, open] = await Promise.all([
    all(pool, `SELECT * FROM b2b_enquiries WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...values, size, (page - 1) * size]),
    one(pool, `SELECT COUNT(*) AS n, (SELECT COUNT(*) FROM b2b_enquiries) AS any_n FROM b2b_enquiries WHERE ${where}`, values),
    one(pool, "SELECT COUNT(*) AS n FROM b2b_enquiries WHERE status = 'new'"),
    id ? one(pool, "SELECT * FROM b2b_enquiries WHERE id = ?", [id]) : null,
  ]);
  const read = (r: (typeof rows)[number]) => decode<Tables<"b2b_enquiries">>("b2b_enquiries", r)!;
  return {
    rows: rows.map(read),
    selected: open ? { ...read(open), isCustomer: (await knownCustomers([String(open.email).toLowerCase()])).size > 0 } : null,
    total: Number(count?.n ?? 0),
    any: Number(count?.any_n ?? 0),
    fresh: Number(fresh?.n ?? 0),
    page,
    size,
  };
}

// ------------------------------------------------------------------- reviews
const REVIEW_VIEWS = { "": "r.status = 'pending'", approved: "r.status = 'approved'", rejected: "r.status = 'rejected'", spam: "r.status = 'spam'" } as const;

export async function loadReviews(params: SearchParams) {
  const pool = await getReadyPool();
  const view = oneOf(params, "view", Object.keys(REVIEW_VIEWS) as (keyof typeof REVIEW_VIEWS)[], "");
  const q = param(params, "q", 80);
  const stars = Number(param(params, "stars", 1));
  const { page, size } = pageOf(params, 20);
  const where = [REVIEW_VIEWS[view], q && "(p.title LIKE ? OR r.author_name LIKE ? OR r.title LIKE ? OR r.body LIKE ?)", stars >= 1 && stars <= 5 && "r.rating = ?"].filter(Boolean).join(" AND ");
  const values = [...(q ? Array(4).fill(like(q)) : []), ...(stars >= 1 && stars <= 5 ? [stars] : [])];
  const [rows, count, counts, shown] = await Promise.all([
    all(
      pool,
      `SELECT r.*, p.title AS product, p.slug AS product_slug, u.email AS author_email, (SELECT url FROM product_images g WHERE g.product_id = p.id AND g.variant_id IS NULL ORDER BY g.sort_order LIMIT 1) AS image
         FROM reviews r JOIN products p ON p.id = r.product_id LEFT JOIN auth_users u ON u.id = r.user_id WHERE ${where} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
      [...values, size, (page - 1) * size],
    ),
    one(pool, `SELECT COUNT(*) AS n FROM reviews r JOIN products p ON p.id = r.product_id WHERE ${where}`, values),
    one(pool, "SELECT COUNT(*) AS any_n, COALESCE(SUM(status = 'pending'), 0) AS waiting FROM reviews"),
    one(pool, "SELECT COUNT(*) AS n, AVG(rating) AS average FROM reviews WHERE status = 'approved'"),
  ]);
  const ids = rows.map((r) => String(r.id));
  const media = ids.length ? await all(pool, `SELECT id, review_id, kind FROM review_media WHERE review_id IN (${marks(ids)}) ORDER BY sort_order`, ids) : [];
  return {
    rows: rows.map((r) => ({
      ...decode<Tables<"reviews">>("reviews", r)!,
      product: { title: String(r.product), slug: String(r.product_slug), image: r.image ? String(r.image) : null },
      email: r.author_email ? String(r.author_email) : null,
      media: media.filter((m) => m.review_id === r.id).map((m) => ({ id: String(m.id), kind: m.kind as "image" | "video", url: reviewMediaUrl(String(m.id), m.kind as "image" | "video") })),
    })),
    total: Number(count?.n ?? 0),
    any: Number(counts?.any_n ?? 0),
    waiting: Number(counts?.waiting ?? 0),
    shown: { count: Number(shown?.n ?? 0), average: shown?.average ? Math.round(Number(shown.average) * 10) / 10 : 0 },
    page,
    size,
  };
}
export type ReviewRow = Awaited<ReturnType<typeof loadReviews>>["rows"][number];

// --------------------------------------------------------------- subscribers
const SUBSCRIBER_SORTS = { new: "created_at DESC", old: "created_at", email: "email", "email-za": "email DESC" } as const;

export function subscriberWhere(params: SearchParams) {
  const view = oneOf(params, "view", ["", "unsubscribed", "all"], "");
  const q = param(params, "q", 80);
  const source = param(params, "source", 40);
  const parts = [view === "all" ? "1 = 1" : view === "unsubscribed" ? "status <> 'subscribed'" : "status = 'subscribed'"];
  const values: string[] = [];
  if (q) {
    parts.push("email LIKE ?");
    values.push(like(q));
  }
  if (source) {
    parts.push("source = ?");
    values.push(source);
  }
  return { sql: parts.join(" AND "), values, sort: SUBSCRIBER_SORTS[oneOf(params, "sort", Object.keys(SUBSCRIBER_SORTS) as (keyof typeof SUBSCRIBER_SORTS)[], "new")] };
}

export async function loadSubscribers(params: SearchParams) {
  const pool = await getReadyPool();
  const where = subscriberWhere(params);
  const { page, size } = pageOf(params, 50);
  const [rows, count, sums, sources] = await Promise.all([
    all(pool, `SELECT * FROM subscribers WHERE ${where.sql} ORDER BY ${where.sort}, id LIMIT ? OFFSET ?`, [...where.values, size, (page - 1) * size]),
    one(pool, `SELECT COUNT(*) AS n FROM subscribers WHERE ${where.sql}`, where.values),
    one(pool, "SELECT COUNT(*) AS any_n, COALESCE(SUM(status = 'subscribed'), 0) AS active, COALESCE(SUM(status = 'subscribed' AND consent_at >= UTC_TIMESTAMP() - INTERVAL 30 DAY), 0) AS recent FROM subscribers"),
    all(pool, "SELECT DISTINCT source FROM subscribers WHERE source IS NOT NULL ORDER BY source LIMIT 30"),
  ]);
  return {
    rows: rows.map((r) => decode<Tables<"subscribers">>("subscribers", r)!),
    total: Number(count?.n ?? 0),
    any: Number(sums?.any_n ?? 0),
    active: Number(sums?.active ?? 0),
    recent: Number(sums?.recent ?? 0),
    sources: sources.map((s) => String(s.source)),
    page,
    size,
  };
}

/** Where someone signed up, in words. */
export const sourceLabel = (source: string | null) => ({ checkout: "Checkout", home: "Homepage", website: "Website", staff: "Your team", account: "Customer account" })[source ?? ""] ?? (source ? source.replace(/[-_]/g, " ") : "Website");
