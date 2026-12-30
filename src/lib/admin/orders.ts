import "server-only";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import { toSqlDateTime } from "@/lib/db/values";
import { INDIAN_STATES } from "@/lib/validation/common";
import { TO_FULFIL } from "./alerts";
import { addDays, isDay, istMidnight, todayIST } from "./date-range";
import { like, oneOf, pageOf, param, type SearchParams } from "./params";

/** The tabs above the order list, and what each one holds. */
const VIEWS = {
  "": "o.archived_at IS NULL AND o.status NOT IN ('expired', 'payment_failed')",
  unfulfilled: TO_FULFIL,
  unpaid: "o.archived_at IS NULL AND (o.status = 'pending_payment' OR (o.status = 'placed' AND o.payment_status = 'cod_pending'))",
  attention: "o.needs_attention = 1",
  unfinished: "o.archived_at IS NULL AND o.status IN ('expired', 'payment_failed')",
  archived: "o.archived_at IS NOT NULL",
} as const;
export type OrderView = keyof typeof VIEWS;

const SORTS = {
  newest: "COALESCE(o.placed_at, o.created_at) DESC",
  oldest: "COALESCE(o.placed_at, o.created_at)",
  "total-high": "o.total_paise DESC",
  "total-low": "o.total_paise",
  "customer-az": "o.customer_name, o.created_at DESC",
  "customer-za": "o.customer_name DESC, o.created_at DESC",
  "delivery-soon": "o.delivery_date IS NULL, o.delivery_date, o.delivery_slot",
  "delivery-late": "o.delivery_date IS NULL, o.delivery_date DESC, o.delivery_slot",
} as const;
export const ORDER_SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "total-high", label: "Total, high to low" },
  { value: "total-low", label: "Total, low to high" },
  { value: "customer-az", label: "Customer, A to Z" },
  { value: "delivery-soon", label: "Delivery day, soonest first" },
];

export type OrderRow = Pick<
  Tables<"orders">,
  | "id"
  | "order_number"
  | "customer_name"
  | "email"
  | "phone"
  | "total_paise"
  | "status"
  | "payment_status"
  | "fulfillment_status"
  | "payment_method"
  | "needs_attention"
  | "placed_at"
  | "created_at"
  | "delivery_date"
  | "delivery_slot"
  | "shipping_method"
  | "source"
  | "archived_at"
> & { tags: string[]; city: string | null; packs: number };

/** Turns the address of the list page into a WHERE clause. Also used by the export, so both match. */
export function orderWhere(params: SearchParams): { sql: string; values: unknown[] } {
  const ids = param(params, "ids", 12_000)
    .split(",")
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
    .slice(0, 250);
  if (ids.length) return { sql: `o.id IN (${ids.map(() => "?").join(", ")})`, values: ids };

  const where: string[] = [VIEWS[oneOf(params, "view", Object.keys(VIEWS) as OrderView[], "")]];
  const values: unknown[] = [];
  const add = (sql: string, ...v: unknown[]) => {
    where.push(sql);
    values.push(...v);
  };
  const q = param(params, "q", 80);
  if (q) {
    const text = like(q);
    const digits = q.replace(/\D/g, "");
    const phone = digits.length >= 4 && /^[+\d\s-]+$/.test(q) ? like(digits.slice(-10)) : text;
    add(
      `(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.email LIKE ? OR o.phone LIKE ? OR o.payment_reference LIKE ?
        OR EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND (i.title LIKE ? OR i.sku LIKE ?)) OR EXISTS (SELECT 1 FROM shipments s WHERE s.order_id = o.id AND s.tracking_number LIKE ?))`,
      text,
      text,
      text,
      phone,
      text,
      text,
      text,
      text,
    );
  }
  const payment = param(params, "payment", 30);
  if (/^[a-z_]+$/.test(payment)) add("o.payment_status = ?", payment);
  const sent = param(params, "sent", 30);
  if (/^[a-z_]+$/.test(sent)) add("o.fulfillment_status = ?", sent);
  const method = param(params, "method", 20);
  if (/^[a-z_]+$/.test(method)) add("o.payment_method = ?", method);
  const source = param(params, "source", 10);
  if (source === "online" || source === "admin") add("o.source = ?", source);
  const from = param(params, "from", 10);
  if (isDay(from)) add("COALESCE(o.placed_at, o.created_at) >= ?", toSqlDateTime(istMidnight(from)));
  const to = param(params, "to", 10);
  if (isDay(to)) add("COALESCE(o.placed_at, o.created_at) < ?", toSqlDateTime(istMidnight(addDays(to, 1))));
  const day = param(params, "day", 10);
  if (isDay(day)) add("o.delivery_date = ?", day);
  const state = param(params, "state", 80);
  if ((INDIAN_STATES as readonly string[]).includes(state)) add("JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address, '$.state')) = ?", state);
  const tag = param(params, "tag", 40);
  if (tag) add("JSON_CONTAINS(COALESCE(o.tags, '[]'), JSON_QUOTE(?))", tag);
  return { sql: where.map((w) => `(${w})`).join(" AND "), values };
}

export const orderSort = (params: SearchParams) => SORTS[oneOf(params, "sort", Object.keys(SORTS) as (keyof typeof SORTS)[], "newest")];

export async function loadOrders(params: SearchParams) {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params);
  const where = orderWhere(params);
  const [rows, count] = await Promise.all([
    all(
      pool,
      `SELECT o.id, o.order_number, o.customer_name, o.email, o.phone, o.total_paise, o.status, o.payment_status, o.fulfillment_status, o.payment_method, o.needs_attention, o.placed_at, o.created_at,
              o.delivery_date, o.delivery_slot, o.shipping_method, o.source, o.archived_at, o.tags, JSON_UNQUOTE(JSON_EXTRACT(o.shipping_address, '$.city')) AS city,
              (SELECT COALESCE(SUM(i.quantity), 0) FROM order_items i WHERE i.order_id = o.id) AS packs
         FROM orders o WHERE ${where.sql} ORDER BY ${orderSort(params)}, o.id LIMIT ? OFFSET ?`,
      [...where.values, size, offset],
    ),
    one(pool, `SELECT COUNT(*) AS n FROM orders o WHERE ${where.sql}`, where.values),
  ]);
  return {
    rows: rows.map((r) => {
      const o = decode<OrderRow>("orders", r)!;
      return { ...o, tags: o.tags ?? [], packs: Number(r.packs) };
    }),
    total: Number(count?.n ?? 0),
    page,
    size,
  };
}

export async function orderCounts(): Promise<Record<"unfulfilled" | "unpaid" | "attention" | "any", number>> {
  const row = await one(
    await getReadyPool(),
    `SELECT COUNT(*) AS n, SUM(${VIEWS.unfulfilled}) AS unfulfilled, SUM(${VIEWS.unpaid}) AS unpaid, SUM(${VIEWS.attention}) AS attention FROM orders o`,
  );
  return { unfulfilled: Number(row?.unfulfilled ?? 0), unpaid: Number(row?.unpaid ?? 0), attention: Number(row?.attention ?? 0), any: Number(row?.n ?? 0) };
}

/** The figures above the list. */
export async function ordersToday() {
  const pool = await getReadyPool();
  const start = toSqlDateTime(istMidnight(todayIST()));
  const [placed, sent, returns] = await Promise.all([
    one(pool, "SELECT COUNT(*) AS n, COALESCE(SUM(o.total_paise), 0) AS paise, COALESCE(SUM((SELECT SUM(i.quantity) FROM order_items i WHERE i.order_id = o.id)), 0) AS packs FROM orders o WHERE o.status = 'placed' AND o.placed_at >= ?", [start]),
    one(pool, "SELECT SUM(shipped_at >= ?) AS sent, SUM(delivered_at >= ?) AS delivered FROM orders WHERE status = 'placed' AND (shipped_at >= ? OR delivered_at >= ?)", [start, start, start, start]),
    one(pool, "SELECT COUNT(*) AS n FROM return_requests WHERE created_at >= ?", [start]),
  ]);
  return { orders: Number(placed?.n ?? 0), paise: Number(placed?.paise ?? 0), packs: Number(placed?.packs ?? 0), sent: Number(sent?.sent ?? 0), delivered: Number(sent?.delivered ?? 0), returns: Number(returns?.n ?? 0) };
}

/** Tags used on earlier orders, for suggestions and the filter. */
export async function knownOrderTags(): Promise<string[]> {
  const rows = await all(await getReadyPool(), "SELECT tags FROM orders WHERE tags IS NOT NULL AND tags <> '[]' ORDER BY created_at DESC LIMIT 500");
  const tags = new Set<string>();
  for (const r of rows) for (const t of decode<{ tags: string[] | null }>("orders", r)?.tags ?? []) tags.add(t);
  return [...tags].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------------- one order

export type Parcel = Pick<
  Tables<"shipments">,
  "id" | "provider" | "carrier" | "tracking_number" | "tracking_url" | "status" | "awb_code" | "label_url" | "shipped_at" | "delivered_at" | "created_at" | "provider_shipment_id"
> & {
  items: { id: string; title: string; variant: string | null; image: string | null; quantity: number }[];
  events: { id: number; text: string; location: string | null; at: string }[];
};

export type TimelineEntry = {
  key: string;
  at: string;
  text: string;
  who: string | null;
  kind: "note" | "update" | "event" | "mail";
  /** The customer sees this on their order page. */
  shown: boolean;
  problem?: string | null;
};

export type ReturnRow = Pick<Tables<"return_requests">, "id" | "order_id" | "status" | "reason" | "details" | "preferred" | "staff_note" | "reply" | "decided_at" | "created_at"> & {
  items: { order_item_id: string; title: string; quantity: number }[];
};

const MAIL_NAMES: Record<string, string> = {
  order_placed: "Order confirmation",
  payment_link: "Link to pay",
  payment_confirmed: "Payment confirmation",
  order_shipped: "Delivery update",
  order_delivered: "Delivered message",
  order_cancelled: "Cancellation",
  refund_issued: "Refund message",
  invoice: "Invoice",
  admin_new_order: "New order alert",
};
const CHANNELS: Record<string, string> = { email: "by email", whatsapp: "on WhatsApp" };

/** Everything the order page shows. Never pass the whole result to the browser: pick what a part needs. */
export async function loadOrder(id: string) {
  const pool = await getReadyPool();
  const order = decode<Tables<"orders">>("orders", await one(pool, "SELECT * FROM orders WHERE id = ?", [id]));
  if (!order) return null;
  const by = [id];
  const [items, payments, refunds, parcels, parcelItems, parcelEvents, events, mails, returns, customer, creator, newer, older] = await Promise.all([
    all(pool, "SELECT * FROM order_items WHERE order_id = ? ORDER BY created_at, title, id", by),
    all(pool, "SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC", by),
    all(pool, "SELECT * FROM refunds WHERE order_id = ? ORDER BY created_at", by),
    all(pool, "SELECT * FROM shipments WHERE order_id = ? ORDER BY created_at", by),
    all(pool, "SELECT si.shipment_id, si.order_item_id, si.quantity FROM shipment_items si JOIN shipments s ON s.id = si.shipment_id WHERE s.order_id = ?", by),
    all(pool, "SELECT e.* FROM shipment_events e JOIN shipments s ON s.id = e.shipment_id WHERE s.order_id = ? ORDER BY e.occurred_at DESC, e.id DESC", by),
    all(pool, "SELECT e.*, COALESCE(NULLIF(p.full_name, ''), p.email) AS who FROM order_events e LEFT JOIN profiles p ON p.id = e.actor_id WHERE e.order_id = ? ORDER BY e.created_at DESC, e.id DESC", by),
    all(pool, "SELECT * FROM notification_log WHERE order_id = ? ORDER BY created_at DESC, id DESC", by),
    all(pool, "SELECT * FROM return_requests WHERE order_id = ? ORDER BY created_at DESC", by),
    one(pool, "SELECT COUNT(*) AS n, COALESCE(SUM(total_paise - refunded_paise), 0) AS spent FROM orders WHERE email = ? AND status = 'placed'", [order.email]),
    order.created_by ? one(pool, "SELECT COALESCE(NULLIF(full_name, ''), email) AS name FROM profiles WHERE id = ?", [order.created_by]) : null,
    one(pool, "SELECT id FROM orders WHERE created_at > ? AND status NOT IN ('expired', 'payment_failed') ORDER BY created_at LIMIT 1", [toSqlDateTime(order.created_at)]),
    one(pool, "SELECT id FROM orders WHERE created_at < ? AND status NOT IN ('expired', 'payment_failed') ORDER BY created_at DESC LIMIT 1", [toSqlDateTime(order.created_at)]),
  ]);

  const lines = items.map((r) => decode<Tables<"order_items">>("order_items", r)!);
  const line = new Map(lines.map((l) => [l.id, l]));
  const timeline: TimelineEntry[] = events.map((r) => {
    const e = decode<Tables<"order_events">>("order_events", r)!;
    return {
      key: `e${e.id}`,
      at: e.created_at,
      text: e.message ?? "",
      who: (r.who as string | null) ?? null,
      kind: e.type === "note" ? "note" : e.type === "update" ? "update" : "event",
      shown: e.visibility === "customer",
    };
  });
  for (const r of mails) {
    const m = decode<Tables<"notification_log">>("notification_log", r)!;
    const name = MAIL_NAMES[m.template] ?? m.template.replace(/_/g, " ");
    const how = CHANNELS[m.channel] ?? "";
    // Nothing went out because this customer has no address, or that message is switched off: not worth a line.
    if (m.status === "skipped" && !m.error?.includes("not configured")) continue;
    timeline.push({
      key: `m${m.id}`,
      at: m.created_at,
      text: m.status === "sent" ? `${name} sent ${how} to ${m.recipient}.` : m.status === "skipped" ? `${name} was not sent ${how}, because this isn't connected yet.` : `${name} could not be sent ${how} to ${m.recipient}.`,
      who: null,
      kind: "mail",
      shown: false,
      problem: m.status === "failed" ? m.error : null,
    });
  }
  timeline.sort((a, b) => b.at.localeCompare(a.at));

  // The private link of the order never leaves the server.
  const { access_token_hash: _, ...safe } = order;
  void _;
  return {
    order: { ...safe, tags: (order.tags as string[] | null) ?? [] },
    items: lines,
    payments: payments.map((r) => decode<Tables<"payments">>("payments", r)!),
    refunds: refunds.map((r) => decode<Tables<"refunds">>("refunds", r)!),
    parcels: parcels.map((r): Parcel => {
      const s = decode<Tables<"shipments">>("shipments", r)!;
      return {
        id: s.id,
        provider: s.provider,
        carrier: s.carrier,
        tracking_number: s.tracking_number,
        tracking_url: s.tracking_url,
        status: s.status,
        awb_code: s.awb_code,
        label_url: s.label_url,
        shipped_at: s.shipped_at,
        delivered_at: s.delivered_at,
        created_at: s.created_at,
        provider_shipment_id: s.provider_shipment_id,
        items: parcelItems
          .filter((i) => i.shipment_id === s.id)
          .flatMap((i) => {
            const l = line.get(String(i.order_item_id));
            return l ? [{ id: l.id, title: l.title, variant: l.variant_title, image: l.image_url, quantity: Number(i.quantity) }] : [];
          }),
        events: parcelEvents
          .filter((e) => e.shipment_id === s.id)
          .map((e) => {
            const x = decode<Tables<"shipment_events">>("shipment_events", e)!;
            return { id: x.id, text: x.description || (x.status.charAt(0).toUpperCase() + x.status.slice(1)).replace(/_/g, " "), location: x.location, at: x.occurred_at ?? x.created_at };
          }),
      };
    }),
    timeline,
    returns: returns.map((r) => toReturn(r)),
    customer: { orders: Number(customer?.n ?? 0), spent: Number(customer?.spent ?? 0) },
    madeBy: (creator?.name as string | undefined) ?? null,
    newer: (newer?.id as string | undefined) ?? null,
    older: (older?.id as string | undefined) ?? null,
  };
}
export type OrderFull = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

function toReturn(row: Parameters<typeof decode>[1]): ReturnRow {
  const r = decode<Tables<"return_requests">>("return_requests", row)!;
  return {
    id: r.id,
    order_id: r.order_id,
    status: r.status,
    reason: r.reason,
    details: r.details,
    preferred: r.preferred,
    staff_note: r.staff_note,
    reply: r.reply,
    decided_at: r.decided_at,
    created_at: r.created_at,
    items: ((r.items as ReturnRow["items"] | null) ?? []).filter((i) => i && i.quantity > 0),
  };
}

// ---------------------------------------------------------------- returns and unfinished baskets

export const RETURN_VIEWS = {
  "": "r.status IN ('requested', 'approved', 'received')",
  answer: "r.status = 'requested'",
  waiting: "r.status = 'approved'",
  settle: "r.status = 'received'",
  closed: "r.status IN ('completed', 'declined', 'cancelled')",
} as const;

export async function loadReturns(params: SearchParams) {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params);
  const where: string[] = [RETURN_VIEWS[oneOf(params, "view", Object.keys(RETURN_VIEWS) as (keyof typeof RETURN_VIEWS)[], "")]];
  const values: unknown[] = [];
  const q = param(params, "q", 80);
  if (q) {
    where.push("(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.email LIKE ? OR r.reason LIKE ?)");
    values.push(like(q), like(q), like(q), like(q));
  }
  const sql = where.map((w) => `(${w})`).join(" AND ");
  const [rows, count, counts] = await Promise.all([
    all(pool, `SELECT r.*, o.order_number, o.customer_name, o.total_paise, o.payment_status FROM return_requests r JOIN orders o ON o.id = r.order_id WHERE ${sql} ORDER BY FIELD(r.status, 'requested', 'received', 'approved') = 0, r.created_at DESC LIMIT ? OFFSET ?`, [...values, size, offset]),
    one(pool, `SELECT COUNT(*) AS n FROM return_requests r JOIN orders o ON o.id = r.order_id WHERE ${sql}`, values),
    one(pool, `SELECT COUNT(*) AS n, SUM(${RETURN_VIEWS.answer}) AS answer, SUM(${RETURN_VIEWS.waiting}) AS waiting, SUM(${RETURN_VIEWS.settle}) AS settle FROM return_requests r`),
  ]);
  return {
    rows: rows.map((r) => ({ ...toReturn(r), number: String(r.order_number), name: String(r.customer_name), paymentStatus: String(r.payment_status) })),
    total: Number(count?.n ?? 0),
    counts: { any: Number(counts?.n ?? 0), answer: Number(counts?.answer ?? 0), waiting: Number(counts?.waiting ?? 0), settle: Number(counts?.settle ?? 0) },
    page,
    size,
  };
}

export type OpenBasket = {
  id: string;
  at: string;
  /** Only known when the customer agreed to be reminded. */
  contact: { name: string; email: string; phone: string | null } | null;
  remindedAt: string | null;
  items: { title: string; variant: string; quantity: number; image: string | null; stock: number | null }[];
  totalPaise: number;
};

/** Baskets that got as far as the checkout but never became an order. The last 30 days. */
export async function loadOpenBaskets(params: SearchParams) {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params, 25);
  const view = oneOf(params, "view", ["", "reminded", "open"] as const, "");
  const where = `c.status = 'active' AND c.stage = 'checkout' AND c.updated_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY AND EXISTS (SELECT 1 FROM cart_items i WHERE i.cart_id = c.id)
    ${view === "reminded" ? "AND c.reminded_at IS NOT NULL" : view === "open" ? "AND c.reminded_at IS NULL AND c.recovery_consent = 1" : ""}`;
  const [carts, count] = await Promise.all([
    all(pool, `SELECT c.id, c.email, c.customer_name, c.phone, c.recovery_consent, c.reminded_at, c.updated_at FROM carts c WHERE ${where} ORDER BY c.updated_at DESC LIMIT ? OFFSET ?`, [size, offset]),
    one(pool, `SELECT COUNT(*) AS n FROM carts c WHERE ${where}`),
  ]);
  const ids = carts.map((c) => String(c.id));
  const items = ids.length
    ? await all(
        pool,
        `SELECT i.cart_id, i.quantity, v.title AS variant, v.price_paise, v.stock, v.track_stock, p.title, (SELECT url FROM product_images x WHERE x.product_id = p.id ORDER BY x.sort_order LIMIT 1) AS image
           FROM cart_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id WHERE i.cart_id IN (${ids.map(() => "?").join(", ")}) ORDER BY i.added_at`,
        ids,
      )
    : [];
  const rows = carts.map((r): OpenBasket => {
    const c = decode<Tables<"carts">>("carts", r)!;
    const mine = items.filter((i) => i.cart_id === c.id);
    return {
      id: c.id,
      at: c.updated_at,
      contact: c.recovery_consent && c.email ? { name: c.customer_name || c.email, email: c.email, phone: c.phone } : null,
      remindedAt: c.reminded_at,
      items: mine.map((i) => ({ title: String(i.title), variant: String(i.variant), quantity: Number(i.quantity), image: i.image as string | null, stock: Number(i.track_stock) ? Number(i.stock) : null })),
      totalPaise: mine.reduce((sum, i) => sum + Number(i.price_paise) * Number(i.quantity), 0),
    };
  });
  return { rows, total: Number(count?.n ?? 0), page, size };
}

/** How well reminders work: baskets that reached the checkout in the last 30 days, and what became of them. */
export async function basketFigures() {
  const row = await one(
    await getReadyPool(),
    `SELECT COUNT(*) AS reached, SUM(c.status = 'converted') AS ordered, SUM(c.reminded_at IS NOT NULL) AS reminded, SUM(c.reminded_at IS NOT NULL AND c.status = 'converted') AS recovered
       FROM carts c WHERE (c.stage = 'checkout' OR c.status = 'converted') AND c.updated_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY`,
  );
  return { reached: Number(row?.reached ?? 0), ordered: Number(row?.ordered ?? 0), reminded: Number(row?.reminded ?? 0), recovered: Number(row?.recovered ?? 0) };
}
