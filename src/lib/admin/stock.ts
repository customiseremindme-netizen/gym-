import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one, todayIst } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import { fromSqlDateTime } from "@/lib/db/values";
import type { BatchDraft } from "@/lib/products/stock";
import { like, oneOf, pageOf, param, type SearchParams } from "./params";

/** Lists behind the inventory pages. */

const IMAGE = "COALESCE((SELECT url FROM product_images i WHERE i.variant_id = v.id ORDER BY i.sort_order LIMIT 1), (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.created_at LIMIT 1))";

/** Orders whose goods are still here: paid or not, but not sent, cancelled or paid back. */
const OPEN = "o.status IN ('pending_payment','placed') AND o.fulfillment_status IN ('unfulfilled','processing','packed','partially_shipped') AND o.payment_status <> 'refunded'";
const HELD = `(SELECT oi.variant_id, SUM(oi.quantity - oi.shipped_quantity) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE ${OPEN} AND oi.variant_id IS NOT NULL GROUP BY oi.variant_id)`;
const WAITING = "(SELECT COUNT(*) FROM stock_alerts a WHERE a.variant_id = v.id AND a.notified_at IS NULL)";

const LOW = "v.track_stock = 1 AND v.stock > 0 AND v.stock <= v.low_stock_threshold AND p.status = 'published'";
const OUT = "v.track_stock = 1 AND v.stock <= 0 AND p.status = 'published'";
const HAS_WAITING = "EXISTS (SELECT 1 FROM stock_alerts a WHERE a.variant_id = v.id AND a.notified_at IS NULL)";
const LISTED = "v.is_active = 1 AND p.status <> 'archived'";

export const STOCK_SORTS = [
  { value: "product", label: "Product, A to Z" },
  { value: "product-za", label: "Product, Z to A" },
  { value: "low", label: "Available, lowest first" },
  { value: "high", label: "Available, highest first" },
  { value: "sku", label: "SKU, A to Z" },
  { value: "sku-za", label: "SKU, Z to A" },
];
const SORT_SQL: Record<string, string> = {
  product: "p.title, v.sort_order",
  "product-za": "p.title DESC, v.sort_order",
  low: "v.track_stock = 0, v.stock, p.title",
  high: "v.track_stock = 0, v.stock DESC, p.title",
  sku: "v.sku",
  "sku-za": "v.sku DESC",
};

export type StockRow = {
  id: string;
  productId: string;
  product: string;
  pack: string;
  sku: string;
  image: string | null;
  status: string;
  /** Stock is counted for this pack. */
  tracked: boolean;
  /** Can be ordered below zero. */
  backorder: boolean;
  available: number;
  inOrders: number;
  low: boolean;
  waiting: number;
};

const toRow = (r: RowDataPacket): StockRow => ({
  id: String(r.id),
  productId: String(r.product_id),
  product: String(r.product),
  pack: String(r.pack),
  sku: String(r.sku ?? ""),
  image: r.image ? String(r.image) : null,
  status: String(r.status),
  tracked: Number(r.track_stock) === 1,
  backorder: Number(r.allow_backorder) === 1,
  available: Number(r.stock),
  inOrders: Math.max(0, Number(r.held ?? 0)),
  low: Number(r.track_stock) === 1 && Number(r.stock) > 0 && Number(r.stock) <= Number(r.low_stock_threshold),
  waiting: Number(r.waiting ?? 0),
});

export async function loadStock(params: SearchParams, perPage = 50): Promise<{ rows: StockRow[]; total: number; page: number; size: number }> {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params, perPage);
  const view = param(params, "view");
  const where = [LISTED];
  const values: unknown[] = [];
  if (view === "low") where.push(LOW);
  if (view === "out") where.push(OUT);
  if (view === "waiting") where.push(HAS_WAITING);
  const q = param(params, "q");
  if (q) {
    where.push("(p.title LIKE ? OR v.title LIKE ? OR v.sku LIKE ? OR v.barcode = ? OR p.vendor LIKE ?)");
    values.push(like(q), like(q), like(q), q, like(q));
  }
  const category = param(params, "category");
  if (category) {
    where.push("(p.category_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?))");
    values.push(category, category);
  }
  const vendor = param(params, "vendor");
  if (vendor) {
    where.push("p.vendor = ?");
    values.push(vendor);
  }
  const sort = SORT_SQL[param(params, "sort")] ?? SORT_SQL[view === "low" || view === "out" ? "low" : "product"];
  const from = `FROM product_variants v JOIN products p ON p.id = v.product_id WHERE ${where.join(" AND ")}`;
  const [rows, count] = await Promise.all([
    all(
      pool,
      `SELECT x.*, COALESCE(h.n, 0) AS held FROM (
         SELECT v.id, v.title AS pack, v.sku, v.stock, v.track_stock, v.allow_backorder, v.low_stock_threshold, p.id AS product_id, p.title AS product, p.status, ${IMAGE} AS image, ${WAITING} AS waiting, ROW_NUMBER() OVER (ORDER BY ${sort}, v.id) AS place
           ${from} ORDER BY ${sort}, v.id LIMIT ? OFFSET ?
       ) x LEFT JOIN ${HELD} h ON h.variant_id = x.id ORDER BY x.place`,
      [...values, size, offset],
    ),
    one(pool, `SELECT COUNT(*) AS n ${from}`, values),
  ]);
  return { rows: rows.map(toRow), total: Number(count?.n ?? 0), page, size };
}

export async function stockCounts() {
  const pool = await getReadyPool();
  const [row, batches] = await Promise.all([
    one(
      pool,
      `SELECT COUNT(*) AS n, SUM(${LOW}) AS low, SUM(${OUT}) AS gone, SUM(${HAS_WAITING}) AS waiting, SUM(IF(v.track_stock = 1 AND v.stock > 0, v.stock, 0)) AS units
         FROM product_variants v JOIN products p ON p.id = v.product_id WHERE ${LISTED}`,
    ),
    one(pool, "SELECT COUNT(*) AS n, SUM(b.best_before BETWEEN ? AND DATE_ADD(?, INTERVAL 30 DAY)) AS soon FROM stock_batches b", [todayIst(), todayIst()]),
  ]);
  return {
    any: Number(row?.n ?? 0),
    low: Number(row?.low ?? 0),
    out: Number(row?.gone ?? 0),
    waiting: Number(row?.waiting ?? 0),
    units: Number(row?.units ?? 0),
    batches: Number(batches?.n ?? 0),
    soon: Number(batches?.soon ?? 0),
  };
}

// -------------------------------------------------------------------- batches

export type BatchRow = {
  id: string;
  packId: string;
  product: string;
  pack: string;
  image: string | null;
  receivedAt: string;
  /** Number of packs that came in. */
  received: number;
  /** The one the shop shows for this pack: the newest that is still in date. */
  current: boolean;
  draft: BatchDraft;
};

export const BATCH_SORTS = [
  { value: "new", label: "Newest first" },
  { value: "date", label: "Best before, soonest first" },
  { value: "product", label: "Product, A to Z" },
];

const toBatch = (r: RowDataPacket): BatchRow => ({
  id: String(r.id),
  packId: String(r.variant_id),
  product: String(r.product),
  pack: String(r.pack),
  image: r.image ? String(r.image) : null,
  receivedAt: fromSqlDateTime(String(r.created_at)) ?? "",
  received: Number(r.quantity_received),
  current: Number(r.current) === 1,
  draft: {
    batch_code: String(r.batch_code),
    made_on: r.made_on ? String(r.made_on) : "",
    best_before: r.best_before ? String(r.best_before) : "",
    quantity: Number(r.quantity_received),
    origin: r.origin ? String(r.origin) : "",
    report_url: r.report_url ? String(r.report_url) : "",
    note: r.note ? String(r.note) : "",
    add_to_stock: false,
  },
});

const BATCHES = `SELECT b.*, v.title AS pack, p.title AS product, ${IMAGE} AS image,
    (b.best_before IS NULL OR b.best_before >= ?) AND NOT EXISTS (SELECT 1 FROM stock_batches n WHERE n.variant_id = b.variant_id AND (n.best_before IS NULL OR n.best_before >= ?) AND (n.created_at > b.created_at)) AS current
  FROM stock_batches b JOIN product_variants v ON v.id = b.variant_id JOIN products p ON p.id = v.product_id`;

export async function loadBatches(params: SearchParams, perPage = 50): Promise<{ rows: BatchRow[]; total: number; page: number; size: number }> {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params, perPage);
  const today = todayIst();
  const where = ["1 = 1"];
  const values: unknown[] = [];
  const q = param(params, "q");
  if (q) {
    where.push("(b.batch_code LIKE ? OR p.title LIKE ? OR v.sku LIKE ? OR b.origin LIKE ?)");
    values.push(like(q), like(q), like(q), like(q));
  }
  const due = param(params, "due");
  if (due === "past") {
    where.push("b.best_before < ?");
    values.push(today);
  } else if (due === "30" || due === "90") {
    where.push("b.best_before BETWEEN ? AND DATE_ADD(?, INTERVAL ? DAY)");
    values.push(today, today, Number(due));
  }
  if (param(params, "report") === "no") where.push("b.report_url IS NULL");
  const sort = { new: "b.created_at DESC", date: "b.best_before IS NULL, b.best_before, b.created_at", product: "p.title, v.sort_order, b.created_at DESC" }[oneOf(params, "sort", ["new", "date", "product"], due ? "date" : "new")];
  const [rows, count] = await Promise.all([
    all(pool, `${BATCHES} WHERE ${where.join(" AND ")} ORDER BY ${sort}, b.id LIMIT ? OFFSET ?`, [today, today, ...values, size, offset]),
    one(pool, `SELECT COUNT(*) AS n FROM stock_batches b JOIN product_variants v ON v.id = b.variant_id JOIN products p ON p.id = v.product_id WHERE ${where.join(" AND ")}`, values),
  ]);
  return { rows: rows.map(toBatch), total: Number(count?.n ?? 0), page, size };
}

// ------------------------------------------------------------------- one pack

export type Movement = { id: number; at: string; delta: number; after: number; reason: string; note: string | null; order: { id: string; number: string } | null; by: string | null };

export async function loadPack(id: string, params: SearchParams) {
  const pool = await getReadyPool();
  const today = todayIst();
  const row = await one(
    pool,
    `SELECT v.id, v.title AS pack, v.sku, v.barcode, v.stock, v.track_stock, v.allow_backorder, v.low_stock_threshold, v.is_active, v.cost_paise, v.price_paise, p.id AS product_id, p.title AS product, p.slug, p.status, ${IMAGE} AS image, ${WAITING} AS waiting,
            (SELECT COALESCE(SUM(oi.quantity - oi.shipped_quantity), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.variant_id = v.id AND ${OPEN}) AS held
       FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?`,
    [id],
  );
  if (!row) return null;
  const { page, size, offset } = pageOf(params, 30);
  const [movements, count, batches, waiting, orders, packs] = await Promise.all([
    all(
      pool,
      `SELECT m.id, m.delta, m.stock_after, m.reason, m.note, m.created_at, o.id AS order_id, o.order_number, COALESCE(u.full_name, u.email) AS by_name
         FROM inventory_movements m LEFT JOIN orders o ON o.id = m.order_id LEFT JOIN profiles u ON u.id = m.actor_id
        WHERE m.variant_id = ? ORDER BY m.id DESC LIMIT ? OFFSET ?`,
      [id, size, offset],
    ),
    one(pool, "SELECT COUNT(*) AS n FROM inventory_movements WHERE variant_id = ?", [id]),
    all(pool, `${BATCHES} WHERE b.variant_id = ? ORDER BY b.created_at DESC LIMIT 50`, [today, today, id]),
    all(pool, "SELECT id, email, created_at FROM stock_alerts WHERE variant_id = ? AND notified_at IS NULL ORDER BY created_at LIMIT 100", [id]),
    all(
      pool,
      `SELECT o.id, o.order_number, o.status, SUM(oi.quantity - oi.shipped_quantity) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE oi.variant_id = ? AND ${OPEN} GROUP BY o.id, o.order_number, o.status HAVING n > 0 ORDER BY MIN(o.created_at) LIMIT 30`,
      [id],
    ),
    all(pool, "SELECT id, title FROM product_variants WHERE product_id = ? AND is_active = 1 ORDER BY sort_order", [String(row.product_id)]),
  ]);
  return {
    ...toRow(row),
    slug: String(row.slug),
    barcode: row.barcode ? String(row.barcode) : null,
    active: Number(row.is_active) === 1,
    lowAt: Number(row.low_stock_threshold),
    costPaise: row.cost_paise === null ? null : Number(row.cost_paise),
    pricePaise: Number(row.price_paise),
    movements: movements.map(
      (m): Movement => ({
        id: Number(m.id),
        at: fromSqlDateTime(String(m.created_at)) ?? "",
        delta: Number(m.delta),
        after: Number(m.stock_after),
        reason: String(m.reason),
        note: m.note ? String(m.note) : null,
        order: m.order_id ? { id: String(m.order_id), number: String(m.order_number) } : null,
        by: m.by_name ? String(m.by_name) : null,
      }),
    ),
    movementCount: Number(count?.n ?? 0),
    page,
    size,
    batches: batches.map(toBatch),
    people: waiting.map((w) => decode<Pick<Tables<"stock_alerts">, "id" | "email" | "created_at">>("stock_alerts", w)!),
    orders: orders.map((o) => ({ id: String(o.id), number: String(o.order_number), unpaid: o.status === "pending_payment", packs: Number(o.n) })),
    siblings: packs.map((v) => ({ id: String(v.id), title: String(v.title) })),
  };
}
export type PackDetail = NonNullable<Awaited<ReturnType<typeof loadPack>>>;
