import "server-only";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import { paiseToRupeesInput } from "@/lib/money";
import { blankProduct, type ProductDraft, type ProductStatus } from "@/lib/products/draft";
import type { OptionDraft, PackDraft, Unit } from "@/lib/products/packs";
import { like, oneOf, pageOf, param, type SearchParams } from "./params";

const COUNTED = "v.is_active = 1 AND v.track_stock = 1 AND v.allow_backorder = 0";
const HAS_PACK = (sql: string) => `EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND ${sql})`;

const VIEWS = {
  "": "1 = 1",
  active: "p.status = 'published'",
  draft: "p.status = 'draft'",
  archived: "p.status = 'archived'",
} as const;

const SORTS = {
  title: "p.title",
  "title-za": "p.title DESC",
  updated: "p.updated_at DESC",
  "updated-old": "p.updated_at",
  newest: "p.created_at DESC",
  oldest: "p.created_at",
  "stock-low": "stock IS NULL, stock",
  "stock-high": "stock IS NULL, stock DESC",
  "price-low": "price IS NULL, price",
  "price-high": "price DESC",
  "category-az": "category IS NULL, category, p.title",
  "category-za": "category DESC, p.title",
  "brand-az": "p.vendor IS NULL, p.vendor, p.title",
  "brand-za": "p.vendor DESC, p.title",
} as const;
export const PRODUCT_SORTS = [
  { value: "title", label: "Name, A to Z" },
  { value: "updated", label: "Changed last" },
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "stock-low", label: "Stock, lowest first" },
  { value: "stock-high", label: "Stock, highest first" },
  { value: "price-low", label: "Price, low to high" },
  { value: "price-high", label: "Price, high to low" },
];

/** Things an owner may have forgotten, as list filters. */
const MISSING = {
  picture: { label: "Picture", sql: "NOT EXISTS (SELECT 1 FROM product_images i WHERE i.product_id = p.id)" },
  description: { label: "Description", sql: "COALESCE(p.short_description, '') = '' AND p.description_md = ''" },
  category: { label: "Category", sql: "p.category_id IS NULL" },
  hsn: { label: "HSN code", sql: "COALESCE(p.hsn_code, '') = ''" },
  gst: { label: "GST rate", sql: "p.gst_rate IS NULL" },
  weight: { label: "Parcel weight", sql: HAS_PACK("v.is_active = 1 AND v.weight_grams = 0") },
  cost: { label: "Cost price", sql: HAS_PACK("v.is_active = 1 AND v.cost_paise IS NULL") },
} as const;
export const MISSING_OPTIONS = Object.entries(MISSING).map(([value, m]) => ({ value, label: m.label }));

const STOCK = {
  in: HAS_PACK("v.is_active = 1 AND (v.stock > 0 OR v.track_stock = 0 OR v.allow_backorder = 1)"),
  low: HAS_PACK(`${COUNTED} AND v.stock > 0 AND v.stock <= v.low_stock_threshold`),
  out: HAS_PACK(`${COUNTED} AND v.stock <= 0`),
} as const;
export const STOCK_OPTIONS = [
  { value: "in", label: "In stock" },
  { value: "low", label: "Running low" },
  { value: "out", label: "A pack is sold out" },
];

export type ProductRow = {
  id: string;
  title: string;
  slug: string;
  status: ProductStatus;
  vendor: string | null;
  type: string | null;
  category: string | null;
  image: string | null;
  packs: number;
  /** Null when no pack counts its stock. */
  stock: number | null;
  soldOut: number;
  low: number;
  price: number | null;
  priceTo: number | null;
  demo: boolean;
};

export function productWhere(params: SearchParams): { sql: string; values: unknown[] } {
  const ids = param(params, "ids", 12_000)
    .split(",")
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
    .slice(0, 250);
  if (ids.length) return { sql: `p.id IN (${ids.map(() => "?").join(", ")})`, values: ids };

  const where: string[] = [VIEWS[oneOf(params, "view", Object.keys(VIEWS) as (keyof typeof VIEWS)[], "")]];
  const values: unknown[] = [];
  const add = (sql: string, ...v: unknown[]) => {
    where.push(sql);
    values.push(...v);
  };
  const q = param(params, "q", 80);
  if (q) {
    const text = like(q);
    add(`(p.title LIKE ? OR p.slug LIKE ? OR p.vendor LIKE ? OR CAST(p.also_known_as AS CHAR) LIKE ? OR ${HAS_PACK("(v.sku LIKE ? OR v.barcode = ?)")})`, text, text, text, text, text, q);
  }
  const category = param(params, "category", 36);
  if (/^[0-9a-f-]{36}$/i.test(category)) add("(p.category_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?))", category, category);
  const collection = param(params, "collection", 36);
  if (/^[0-9a-f-]{36}$/i.test(collection)) add("EXISTS (SELECT 1 FROM collection_products cp WHERE cp.product_id = p.id AND cp.collection_id = ?)", collection);
  const vendor = param(params, "vendor", 120);
  if (vendor) add("p.vendor = ?", vendor);
  const type = param(params, "type", 80);
  if (type) add("p.product_type = ?", type);
  const tag = param(params, "tag", 40);
  if (tag) add("JSON_CONTAINS(COALESCE(p.tags, '[]'), JSON_QUOTE(?))", tag);
  const stock = param(params, "stock", 10);
  if (Object.hasOwn(STOCK, stock)) add(STOCK[stock as keyof typeof STOCK]);
  const missing = param(params, "missing", 20);
  if (Object.hasOwn(MISSING, missing)) add(MISSING[missing as keyof typeof MISSING].sql);
  return { sql: where.map((w) => `(${w})`).join(" AND "), values };
}

export const productSort = (params: SearchParams) => SORTS[oneOf(params, "sort", Object.keys(SORTS) as (keyof typeof SORTS)[], "title")];

const LIST = `SELECT p.id, p.title, p.slug, p.status, p.vendor, p.product_type, p.is_demo, IF(m.name IS NULL, c.name, CONCAT(m.name, ' › ', c.name)) AS category,
    (SELECT i.url FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.created_at LIMIT 1) AS image, s.packs, s.stock, s.sold_out, s.low, s.price, s.price_to
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN categories m ON m.id = c.parent_id
  LEFT JOIN (SELECT v.product_id, COUNT(*) AS packs, SUM(IF(v.is_active = 1 AND v.track_stock = 1, v.stock, NULL)) AS stock, SUM(IF(${COUNTED} AND v.stock <= 0, 1, 0)) AS sold_out,
      SUM(IF(${COUNTED} AND v.stock > 0 AND v.stock <= v.low_stock_threshold, 1, 0)) AS low, MIN(IF(v.is_active = 1, v.price_paise, NULL)) AS price, MAX(IF(v.is_active = 1, v.price_paise, NULL)) AS price_to
    FROM product_variants v GROUP BY v.product_id) s ON s.product_id = p.id`;

export async function loadProducts(params: SearchParams) {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params);
  const where = productWhere(params);
  const [rows, total] = await Promise.all([
    all(pool, `${LIST} WHERE ${where.sql} ORDER BY ${productSort(params)}, p.title, p.id LIMIT ? OFFSET ?`, [...where.values, size, offset]),
    one(pool, `SELECT COUNT(*) AS n FROM products p WHERE ${where.sql}`, where.values),
  ]);
  const text = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
  const number = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    rows: rows.map(
      (r): ProductRow => ({
        id: String(r.id),
        title: String(r.title),
        slug: String(r.slug),
        status: r.status as ProductStatus,
        vendor: text(r.vendor),
        type: text(r.product_type),
        category: text(r.category),
        image: text(r.image),
        packs: Number(r.packs ?? 0),
        stock: number(r.stock),
        soldOut: Number(r.sold_out ?? 0),
        low: Number(r.low ?? 0),
        price: number(r.price),
        priceTo: number(r.price_to),
        demo: Number(r.is_demo) === 1,
      }),
    ),
    total: Number(total?.n ?? 0),
    page,
    size,
  };
}

export async function productCounts() {
  const pool = await getReadyPool();
  const row = await one(pool, "SELECT COUNT(*) AS any_, SUM(status = 'published') AS active, SUM(status = 'draft') AS draft, SUM(status = 'archived') AS archived FROM products");
  return { any: Number(row?.any_ ?? 0), active: Number(row?.active ?? 0), draft: Number(row?.draft ?? 0), archived: Number(row?.archived ?? 0) };
}

/** Different values of a text column, most used first. */
async function used(column: "vendor" | "product_type" | "country_of_origin" | "origin_place"): Promise<string[]> {
  const pool = await getReadyPool();
  const rows = await all(pool, `SELECT ${column} AS v, COUNT(*) AS n FROM products WHERE COALESCE(${column}, '') <> '' GROUP BY ${column} ORDER BY n DESC, v LIMIT 300`);
  return rows.map((r) => String(r.v)).sort((a, b) => a.localeCompare(b));
}

/** Different values inside a list column (tags, "suitable for"). */
async function usedInLists(column: "tags" | "dietary"): Promise<string[]> {
  const pool = await getReadyPool();
  const rows = await all(pool, `SELECT DISTINCT CAST(${column} AS CHAR) AS v FROM products WHERE ${column} IS NOT NULL LIMIT 2000`);
  const found = new Set<string>();
  for (const r of rows) {
    try {
      for (const t of JSON.parse(String(r.v)) as unknown[]) if (typeof t === "string" && t) found.add(t);
    } catch {
      /* not a list */
    }
  }
  return [...found].sort((a, b) => a.localeCompare(b));
}

export type CategoryChoice = { id: string; name: string; parentId: string | null; parent: string | null; active: boolean };

export async function categoryChoices(): Promise<CategoryChoice[]> {
  const pool = await getReadyPool();
  const rows = await all(
    pool,
    `SELECT c.id, c.name, c.parent_id, c.is_active, m.name AS parent FROM categories c LEFT JOIN categories m ON m.id = c.parent_id
      ORDER BY COALESCE(m.sort_order, c.sort_order), COALESCE(m.name, c.name), c.parent_id IS NOT NULL, c.sort_order, c.name`,
  );
  return rows.map((r) => ({ id: String(r.id), name: String(r.name), parentId: r.parent_id ? String(r.parent_id) : null, parent: r.parent ? String(r.parent) : null, active: Number(r.is_active) === 1 }));
}

/** "Spices › Whole spices" for select boxes. */
export const categoryLabel = (c: CategoryChoice) => (c.parent ? `${c.parent} › ${c.name}` : c.name);

export async function collectionChoices() {
  const pool = await getReadyPool();
  const rows = await all(pool, "SELECT id, title, kind FROM collections ORDER BY title LIMIT 500");
  return rows.map((r) => ({ id: String(r.id), title: String(r.title), kind: r.kind as "manual" | "smart" }));
}

export async function productChoices() {
  const [vendors, types, tags, dietary, places, countries, categories, collections] = await Promise.all([
    used("vendor"),
    used("product_type"),
    usedInLists("tags"),
    usedInLists("dietary"),
    used("origin_place"),
    used("country_of_origin"),
    categoryChoices(),
    collectionChoices(),
  ]);
  return { vendors, types, tags, dietary, places, countries, categories, collections };
}
export type ProductChoices = Awaited<ReturnType<typeof productChoices>>;

type Full = Tables<"products"> & { product_variants: Tables<"product_variants">[]; product_images: Tables<"product_images">[] };

async function read(ids: string[]): Promise<Full[]> {
  if (!ids.length) return [];
  const pool = await getReadyPool();
  const marks = ids.map(() => "?").join(", ");
  const [rows, variants, images] = await Promise.all([
    all(pool, `SELECT * FROM products WHERE id IN (${marks})`, ids),
    all(pool, `SELECT * FROM product_variants WHERE product_id IN (${marks}) ORDER BY sort_order, created_at`, ids),
    all(pool, `SELECT * FROM product_images WHERE product_id IN (${marks}) ORDER BY sort_order, created_at`, ids),
  ]);
  const product_variants = Map.groupBy(variants.map((v) => decode<Tables<"product_variants">>("product_variants", v)!), (v) => v.product_id);
  const product_images = Map.groupBy(images.map((i) => decode<Tables<"product_images">>("product_images", i)!), (i) => i.product_id);
  const found = new Map(rows.map((r) => [String(r.id), decode<Tables<"products">>("products", r)!]));
  // In the order that was asked for.
  return ids.flatMap((id) => {
    const p = found.get(id);
    return p ? [{ ...p, product_variants: product_variants.get(id) ?? [], product_images: product_images.get(id) ?? [] }] : [];
  });
}

/** Rebuilds the options from the packs: the values in the order they first appear. */
function optionsOf(names: string[], variants: Tables<"product_variants">[]): { options: OptionDraft[]; picks: Map<string, string[]> } {
  const wanted = names.filter(Boolean).slice(0, 3);
  const plain = wanted.length === 0;
  const used = plain ? ["Pack size"] : wanted;
  const options: OptionDraft[] = used.map((name, i) => ({ key: `o${i}`, name, values: [] }));
  const picks = new Map<string, string[]>();
  for (const v of variants) {
    const texts = used.length === 1 ? [v.option1 || v.title] : [v.option1 || v.title, v.option2 || "", v.option3 || ""].slice(0, used.length);
    picks.set(
      v.id,
      texts.map((text, i) => {
        const option = options[i]!;
        let value = option.values.find((x) => x.text.toLowerCase() === text.toLowerCase());
        if (!value) {
          value = { key: `${option.key}v${option.values.length}`, text };
          option.values.push(value);
        }
        return value.key;
      }),
    );
  }
  return { options, picks };
}

const listOf = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** A saved product in the shape of the editor. */
function draftOf(p: Full, collections: string[]): ProductDraft {
  const { options, picks } = optionsOf(p.option_names ?? [], p.product_variants);
  const packs: PackDraft[] = p.product_variants.map((v) => ({
    key: v.id,
    id: v.id,
    picks: picks.get(v.id) ?? [],
    price: paiseToRupeesInput(v.price_paise),
    mrp: v.mrp_paise > v.price_paise ? paiseToRupeesInput(v.mrp_paise) : "",
    cost: paiseToRupeesInput(v.cost_paise),
    sku: v.sku,
    barcode: v.barcode ?? "",
    weight: v.weight_grams || null,
    amount: v.content_amount,
    unit: (v.content_unit as Unit | null) ?? "",
    tracked: v.track_stock,
    backorder: v.allow_backorder,
    lowAt: v.low_stock_threshold,
    stock: v.stock,
    stockWas: v.stock,
    active: v.is_active,
  }));
  const blank = blankProduct();
  return {
    title: p.title,
    slug: p.slug,
    status: p.status as ProductStatus,
    short_description: p.short_description ?? "",
    description_md: p.description_md,
    category_id: p.category_id ?? "",
    vendor: p.vendor ?? "",
    product_type: p.product_type ?? "",
    tags: p.tags ?? [],
    collections,
    options: packs.length ? options : blank.options,
    packs: packs.length ? packs : blank.packs,
    pictures: p.product_images.map((i) => ({
      key: i.id,
      id: i.id,
      url: i.url,
      alt: i.alt,
      kind: i.kind === "cutout" ? "cutout" : "photo",
      width: i.width,
      height: i.height,
      pack: i.variant_id ?? "",
    })),
    also_known_as: p.also_known_as ?? [],
    ingredients: p.ingredients ?? "",
    allergens: p.allergens ?? "",
    dietary_mark: p.dietary_mark === "veg" || p.dietary_mark === "non_veg" ? p.dietary_mark : "",
    dietary: p.dietary ?? [],
    nutrition: listOf<Partial<ProductDraft["nutrition"][number]>>(p.nutrition).map((n) => ({ nutrient: n.nutrient ?? "", per_100g: n.per_100g ?? "", per_serving: n.per_serving ?? "", rda: n.rda ?? "" })),
    nutrition_note: p.nutrition_note ?? "",
    claims: listOf<Partial<ProductDraft["claims"][number]>>(p.claims).map((c) => ({ label: c.label ?? "", approved: !!c.approved })),
    certifications: listOf<Partial<ProductDraft["certifications"][number]>>(p.certifications).map((c) => ({ name: c.name ?? "", number: c.number ?? "", approved: !!c.approved })),
    attributes: listOf<Partial<ProductDraft["attributes"][number]>>(p.attributes).map((a) => ({ label: a.label ?? "", value: a.value ?? "" })),
    storage_instructions: p.storage_instructions ?? "",
    how_to_use: p.how_to_use ?? "",
    shelf_life: p.shelf_life ?? "",
    shelf_life_approved: p.shelf_life_approved,
    origin_place: p.origin_place ?? "",
    country_of_origin: p.country_of_origin,
    manufacturer_info: p.manufacturer_info ?? "",
    fssai_license: p.fssai_license ?? "",
    hsn_code: p.hsn_code ?? "",
    gst_rate: p.gst_rate === null ? "" : String(Number(p.gst_rate)),
    is_featured: p.is_featured,
    is_perishable: p.is_perishable,
    pairs_with: p.pairs_with ?? [],
    seo_title: p.seo_title ?? "",
    seo_description: p.seo_description ?? "",
  };
}

/** Many saved products at once, without their collections. */
export async function loadDrafts(ids: string[]): Promise<{ id: string; draft: ProductDraft }[]> {
  return (await read(ids)).map((p) => ({ id: p.id, draft: draftOf(p, []) }));
}

/** The saved product as the editor works with it. */
export async function loadProductDraft(id: string) {
  const [p] = await read([id]);
  if (!p) return null;
  const pool = await getReadyPool();
  const [collections, waiting, movement] = await Promise.all([
    all(pool, "SELECT cp.collection_id AS id FROM collection_products cp JOIN collections c ON c.id = cp.collection_id WHERE cp.product_id = ? AND c.kind = 'manual'", [id]),
    one(pool, "SELECT COUNT(*) AS n FROM stock_alerts a JOIN product_variants v ON v.id = a.variant_id WHERE v.product_id = ? AND a.notified_at IS NULL", [id]),
    one(
      pool,
      `SELECT COALESCE(SUM(oi.quantity), 0) AS n, COUNT(DISTINCT o.id) AS orders FROM order_items oi JOIN product_variants v ON v.id = oi.variant_id JOIN orders o ON o.id = oi.order_id
        WHERE v.product_id = ? AND o.status = 'placed' AND o.placed_at > UTC_TIMESTAMP(3) - INTERVAL 90 DAY`,
      [id],
    ),
  ]);
  return {
    draft: draftOf(p, collections.map((c) => String(c.id))),
    id: p.id,
    demo: p.is_demo,
    updatedAt: p.updated_at,
    publishedAt: p.published_at,
    waiting: Number(waiting?.n ?? 0),
    sold: { packs: Number(movement?.n ?? 0), orders: Number(movement?.orders ?? 0) },
  };
}
export type LoadedProduct = NonNullable<Awaited<ReturnType<typeof loadProductDraft>>>;

/** The products before and after this one in the alphabetical list. */
export async function neighbours(id: string, title: string) {
  const pool = await getReadyPool();
  const [before, after] = await Promise.all([
    one(pool, "SELECT id, title FROM products WHERE (title < ? OR (title = ? AND id < ?)) AND status <> 'archived' ORDER BY title DESC, id DESC LIMIT 1", [title, title, id]),
    one(pool, "SELECT id, title FROM products WHERE (title > ? OR (title = ? AND id > ?)) AND status <> 'archived' ORDER BY title, id LIMIT 1", [title, title, id]),
  ]);
  const link = (r: typeof before) => (r ? { href: `/admin/products/${r.id}`, title: String(r.title) } : null);
  return { before: link(before), after: link(after) };
}
