import "server-only";
import { parseRules } from "@/lib/commerce/collections";
import { getRuleMatches } from "@/lib/data/catalog";
import type { Tables } from "@/lib/db/database.types";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one } from "@/lib/db/rpc/helpers";
import { patternOf, toneOf, type PatternName, type ToneName } from "@/lib/design/tones";
import type { CategoryDraft, CollectionDraft } from "@/lib/products/shelves";
import { like, oneOf, pageOf, param, type SearchParams } from "./params";

/** Loads categories and collections for the admin. */

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export type CollectionRow = { id: string; title: string; slug: string; kind: "manual" | "smart"; active: boolean; image: string | null; tone: ToneName; products: number };

const COLLECTION_VIEWS = { "": "1 = 1", manual: "kind = 'manual'", smart: "kind = 'smart'", hidden: "is_active = 0" } as const;
const COLLECTION_ORDER = { title: "title", "title-za": "title DESC", updated: "updated_at DESC" } as const;

export async function loadCollections(params: SearchParams) {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params);
  const view = COLLECTION_VIEWS[oneOf(params, "view", Object.keys(COLLECTION_VIEWS) as (keyof typeof COLLECTION_VIEWS)[], "")];
  const sort = COLLECTION_ORDER[oneOf(params, "sort", Object.keys(COLLECTION_ORDER) as (keyof typeof COLLECTION_ORDER)[], "title")];
  const q = param(params, "q", 80);
  const where = `${view}${q ? " AND title LIKE ?" : ""}`;
  const values = q ? [like(q)] : [];
  const [rows, total, any] = await Promise.all([
    all(
      pool,
      `SELECT c.id, c.title, c.slug, c.kind, c.is_active, c.image_url, c.tone, c.match_mode, CAST(c.rules AS CHAR) AS rules,
          (SELECT COUNT(*) FROM collection_products cp JOIN products p ON p.id = cp.product_id AND p.status = 'published' WHERE cp.collection_id = c.id) AS n
         FROM collections c WHERE ${where} ORDER BY ${sort}, id LIMIT ? OFFSET ?`,
      [...values, size, offset],
    ),
    one(pool, `SELECT COUNT(*) AS n FROM collections WHERE ${where}`, values),
    one(pool, "SELECT COUNT(*) AS n FROM collections"),
  ]);
  const list = await Promise.all(
    rows.map(async (r): Promise<CollectionRow> => {
      const smart = r.kind === "smart";
      const products = smart ? (await getRuleMatches(parseRules(JSON.parse(String(r.rules ?? "[]"))), r.match_mode === "any" ? "any" : "all", "")).length : Number(r.n);
      return { id: String(r.id), title: String(r.title), slug: String(r.slug), kind: smart ? "smart" : "manual", active: Number(r.is_active) === 1, image: r.image_url ? String(r.image_url) : null, tone: toneOf(String(r.tone)), products };
    }),
  );
  return { rows: list, total: Number(total?.n ?? 0), any: Number(any?.n ?? 0), page, size };
}

export async function loadCollectionDraft(id: string): Promise<{ id: string; draft: CollectionDraft } | null> {
  if (!isId(id)) return null;
  const pool = await getReadyPool();
  const raw = await one(pool, "SELECT * FROM collections WHERE id = ?", [id]);
  if (!raw) return null;
  const c = decode("collections", raw) as unknown as Tables<"collections">;
  const products = await all(pool, "SELECT product_id AS id FROM collection_products WHERE collection_id = ? ORDER BY position, product_id", [id]);
  return {
    id: c.id,
    draft: {
      title: c.title,
      slug: c.slug,
      description_md: c.description_md,
      kind: c.kind === "smart" ? "smart" : "manual",
      match_mode: c.match_mode === "any" ? "any" : "all",
      rules: parseRules(c.rules),
      sort_by: c.sort_by,
      products: products.map((p) => String(p.id)),
      is_active: c.is_active,
      picture: { url: c.image_url ?? "", alt: c.image_alt ?? "" },
      tone: toneOf(c.tone),
      seo_title: c.seo_title ?? "",
      seo_description: c.seo_description ?? "",
    },
  };
}

export type CategoryRow = { id: string; name: string; slug: string; localName: string | null; active: boolean; inMenu: boolean; tone: ToneName; pattern: PatternName; image: string | null; products: number; children: CategoryRow[] };

/** All categories in the order of the shop, shelves inside their department. */
export async function loadCategoryTree(): Promise<CategoryRow[]> {
  const pool = await getReadyPool();
  const rows = await all(
    pool,
    `SELECT c.id, c.parent_id, c.name, c.slug, c.local_name, c.is_active, c.show_in_menu, c.tone, c.pattern, c.image_url,
        (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS n
       FROM categories c ORDER BY c.sort_order, c.name`,
  );
  const make = (r: (typeof rows)[number]): CategoryRow => ({
    id: String(r.id),
    name: String(r.name),
    slug: String(r.slug),
    localName: r.local_name ? String(r.local_name) : null,
    active: Number(r.is_active) === 1,
    inMenu: Number(r.show_in_menu) === 1,
    tone: toneOf(String(r.tone)),
    pattern: patternOf(String(r.pattern)),
    image: r.image_url ? String(r.image_url) : null,
    products: Number(r.n),
    children: rows.filter((x) => x.parent_id === r.id).map(make),
  });
  return rows.filter((r) => !r.parent_id).map(make);
}

export async function loadCategoryDraft(id: string): Promise<{ id: string; draft: CategoryDraft; products: number; children: { id: string; name: string }[] } | null> {
  if (!isId(id)) return null;
  const pool = await getReadyPool();
  const raw = await one(pool, "SELECT * FROM categories WHERE id = ?", [id]);
  if (!raw) return null;
  const c = decode("categories", raw) as unknown as Tables<"categories">;
  const [count, children] = await Promise.all([
    one(pool, "SELECT COUNT(*) AS n FROM products p WHERE p.category_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?)", [id, id]),
    all(pool, "SELECT id, name FROM categories WHERE parent_id = ? ORDER BY sort_order, name", [id]),
  ]);
  return {
    id: c.id,
    products: Number(count?.n ?? 0),
    children: children.map((x) => ({ id: String(x.id), name: String(x.name) })),
    draft: {
      name: c.name,
      local_name: c.local_name ?? "",
      slug: c.slug,
      description: c.description ?? "",
      parent_id: c.parent_id ?? "",
      picture: { url: c.image_url ?? "", alt: c.image_alt ?? "" },
      tone: toneOf(c.tone),
      pattern: patternOf(c.pattern),
      is_active: c.is_active,
      show_in_menu: c.show_in_menu,
      seo_title: c.seo_title ?? "",
      seo_description: c.seo_description ?? "",
    },
  };
}
