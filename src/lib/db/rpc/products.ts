import type { Pool, PoolConnection } from "mysql2/promise";
import { q } from "../ddl";
import { raise, type DbContext } from "../rest/context";
import { prepareUpdate } from "../rows";
import { TABLES } from "../schema";
import { fromDb } from "../values";
import { actorId, all, exec, heldByOrders, insertRow, int, moveStock, objects, one, requirePerm, str, tx } from "./helpers";

/** Saving a product touches several tables: everything is saved, or nothing is. */

const PRODUCT_FIELDS = [
  "title", "slug", "short_title", "short_description", "description_md", "status", "category_id", "vendor", "product_type", "tags", "option_names", "also_known_as",
  "ingredients", "allergens", "dietary_mark", "dietary", "nutrition", "nutrition_note", "claims", "certifications", "attributes", "storage_instructions", "how_to_use",
  "shelf_life", "shelf_life_approved", "origin_place", "country_of_origin", "manufacturer_info", "fssai_license", "hsn_code", "gst_rate", "is_featured", "is_perishable",
  "is_demo", "pairs_with", "seo_title", "seo_description", "og_image_url",
];
const PACK_FIELDS = [
  "title", "option1", "option2", "option3", "sku", "barcode", "weight_grams", "content_amount", "content_unit", "mrp_paise", "price_paise", "cost_paise", "track_stock",
  "allow_backorder", "low_stock_threshold", "is_active",
];

const only = (row: Record<string, unknown>, fields: string[]) => Object.fromEntries(fields.filter((f) => row[f] !== undefined).map((f) => [f, row[f]]));

async function updateRow(conn: PoolConnection, table: string, id: string, input: Record<string, unknown>) {
  const row = prepareUpdate(table, TABLES[table]!, input);
  const cols = Object.keys(row);
  // Raw dates stay out of this: the time of the change comes from the database.
  await exec(conn, `UPDATE ${q(table)} SET ${[...cols.map((c) => `${q(c)} = ?`), "updated_at = CURRENT_TIMESTAMP(3)"].join(", ")} WHERE id = ?`, [...cols.map((c) => row[c]), id]);
}

/** After an address changed: the old one sends visitors on, and older redirects lead straight to the new one. */
export async function movedTo(conn: PoolConnection, from: string, to: string) {
  await exec(conn, "DELETE FROM redirects WHERE from_path IN (?, ?)", [from, to]);
  await exec(conn, "UPDATE redirects SET to_path = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE to_path = ?", [to, from]);
  await insertRow(conn, "redirects", { from_path: from, to_path: to });
}

/**
 * Creates or changes a product with its packs, pictures and hand-picked collections.
 *
 * - `p_packs`: the packs in order. Each has a `key`, an `id` once it exists, its columns and
 *   `stock_change`: how many to add or take away (needs the stock permission).
 * - `p_pictures`: the pictures in order; `pack` is the key of the pack a picture belongs to.
 * - `p_collections`: ids of hand-picked collections, or null to leave them as they are.
 */
export async function save_product(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "products.write");
  const product = only((args.p_product ?? {}) as Record<string, unknown>, PRODUCT_FIELDS);
  const packs = objects(args.p_packs);
  const pictures = args.p_pictures === null || args.p_pictures === undefined ? null : objects(args.p_pictures);
  const collections = Array.isArray(args.p_collections) ? [...new Set(args.p_collections.map(String))] : null;
  const wantedId = str(args.p_id);
  const slug = String(product.slug ?? "");
  const actor = actorId(ctx);
  if (!packs.length) raise("NO_PACKS");
  if (packs.some((p) => int(p.stock_change))) requirePerm(ctx, "inventory.write");

  return tx(pool, async (conn) => {
    const was = wantedId ? await one(conn, "SELECT id, slug, status, published_at FROM products WHERE id = ? FOR UPDATE", [wantedId]) : undefined;
    if (wantedId && !was) raise("PRODUCT_NOT_FOUND");
    if (await one(conn, "SELECT 1 AS x FROM products WHERE slug = ? AND id <> ?", [slug, wantedId ?? ""])) raise("SLUG_TAKEN");
    const skus = packs.map((p) => String(p.sku ?? ""));
    const clash = await one(conn, `SELECT sku FROM product_variants WHERE sku IN (${skus.map(() => "?").join(", ")}) AND product_id <> ? LIMIT 1`, [...skus, wantedId ?? ""]);
    if (clash) raise(`SKU_TAKEN:${clash.sku}`);

    const now = new Date().toISOString();
    let id: string;
    if (was) {
      id = String(was.id);
      await updateRow(conn, "products", id, { ...product, ...(product.status === "published" && !was.published_at ? { published_at: now } : {}) });
      if (was.published_at && was.slug !== slug) await movedTo(conn, `/products/${was.slug}`, `/products/${slug}`);
    } else {
      // A new product comes first in the shop, until the owner decides otherwise.
      const first = await one(conn, "SELECT COALESCE(MIN(sort_order), 1) - 1 AS n FROM products");
      id = String(await insertRow(conn, "products", { ...product, sort_order: Number(first?.n ?? 0), published_at: product.status === "published" ? now : null }));
    }

    // ---- packs
    const existing = new Map((await all(conn, "SELECT id, sku, stock FROM product_variants WHERE product_id = ? FOR UPDATE", [id])).map((v) => [String(v.id), v]));
    const kept = new Set(packs.map((p) => str(p.id)).filter((x): x is string => !!x));
    for (const known of kept) if (!existing.has(known)) raise("VARIANT_NOT_FOUND");
    const gone = [...existing.keys()].filter((v) => !kept.has(v));
    if (gone.length) await exec(conn, `DELETE FROM product_variants WHERE id IN (${gone.map(() => "?").join(", ")})`, gone);
    // Two packs may swap their codes: codes that change make room first.
    for (const p of packs) {
      const row = p.id ? existing.get(String(p.id)) : undefined;
      if (row && row.sku !== p.sku) await exec(conn, "UPDATE product_variants SET sku = CONCAT('~', id) WHERE id = ?", [row.id]);
    }
    const idByKey = new Map<string, string>();
    let stockAdded = false;
    for (const [i, p] of packs.entries()) {
      const row = { ...only(p, PACK_FIELDS), sort_order: i };
      let packId = str(p.id);
      if (packId) await updateRow(conn, "product_variants", packId, row);
      else packId = String(await insertRow(conn, "product_variants", { ...row, product_id: id, stock: 0 }));
      idByKey.set(String(p.key ?? packId), packId);
      const before = Number(existing.get(packId)?.stock ?? 0);
      // Some may have been sold since the page was opened: never go below zero because of that.
      const wanted = int(p.stock_change) ?? 0;
      const change = wanted < 0 ? Math.max(wanted, -Math.max(0, before)) : wanted;
      if (change) await moveStock(conn, { id: packId, stock: before }, change, { reason: p.id ? "correction" : "initial", note: p.id ? "Changed on the product page" : "Opening stock", actor });
      if (change > 0) stockAdded = true;
    }

    // ---- pictures
    if (pictures) {
      const saved = new Set((await all(conn, "SELECT id FROM product_images WHERE product_id = ?", [id])).map((r) => String(r.id)));
      const staying = new Set(pictures.map((p) => str(p.id)).filter((x): x is string => !!x && saved.has(x)));
      const removed = [...saved].filter((x) => !staying.has(x));
      if (removed.length) await exec(conn, `DELETE FROM product_images WHERE id IN (${removed.map(() => "?").join(", ")})`, removed);
      for (const [i, p] of pictures.entries()) {
        const row = { url: p.url, alt: p.alt, kind: p.kind, width: int(p.width), height: int(p.height), sort_order: i, variant_id: p.pack ? (idByKey.get(String(p.pack)) ?? null) : null };
        const known = str(p.id);
        if (known && staying.has(known)) {
          const values = prepareUpdate("product_images", TABLES.product_images!, row);
          const cols = Object.keys(values);
          await exec(conn, `UPDATE product_images SET ${cols.map((c) => `${q(c)} = ?`).join(", ")} WHERE id = ?`, [...cols.map((c) => values[c]), known]);
        } else await insertRow(conn, "product_images", { ...row, product_id: id });
      }
    }

    // ---- collections picked by hand
    if (collections) {
      const now = (await all(conn, "SELECT cp.collection_id AS id FROM collection_products cp JOIN collections c ON c.id = cp.collection_id WHERE cp.product_id = ? AND c.kind = 'manual'", [id])).map((r) => String(r.id));
      const leave = now.filter((c) => !collections.includes(c));
      if (leave.length) await exec(conn, `DELETE FROM collection_products WHERE product_id = ? AND collection_id IN (${leave.map(() => "?").join(", ")})`, [id, ...leave]);
      for (const c of collections.filter((c) => !now.includes(c))) {
        const target = await one(conn, "SELECT id, (SELECT COALESCE(MAX(position), -1) + 1 FROM collection_products WHERE collection_id = c.id) AS next FROM collections c WHERE id = ? AND kind = 'manual'", [c]);
        if (target) await insertRow(conn, "collection_products", { collection_id: c, product_id: id, position: Number(target.next) });
      }
    }

    return { id, slug, status_was: was ? (fromDb(TABLES.products!.columns.status!, was.status) as string) : null, stock_added: stockAdded };
  });
}

/** Changes some columns of many products and packs at once (the spreadsheet-like editor). */
export async function change_products(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  const products = objects(args.p_products);
  const packs = objects(args.p_packs);
  // Staff who only look after the stock may count it here, but change nothing else.
  const counts = packs.filter((p) => int(p.stock_change) || int(p.counted) !== null);
  if (products.length || packs.length > counts.length || counts.some((p) => Object.keys(only(p, PACK_FIELDS)).length)) requirePerm(ctx, "products.write");
  if (counts.length) requirePerm(ctx, "inventory.write");
  return tx(pool, async (conn) => {
    const now = new Date().toISOString();
    for (const p of products) {
      const was = await one(conn, "SELECT id, published_at FROM products WHERE id = ? FOR UPDATE", [str(p.id) ?? ""]);
      if (!was) raise("PRODUCT_NOT_FOUND");
      const row = only(p, PRODUCT_FIELDS);
      await updateRow(conn, "products", String(was.id), { ...row, ...(row.status === "published" && !was.published_at ? { published_at: now } : {}) });
    }
    // Codes that change make room first, so two packs may swap theirs.
    for (const p of packs) if (p.sku !== undefined) await exec(conn, "UPDATE product_variants SET sku = CONCAT('~', id) WHERE id = ?", [str(p.id) ?? ""]);
    const touched = new Set<string>();
    for (const p of packs) {
      const was = await one(conn, "SELECT id, product_id, stock FROM product_variants WHERE id = ? FOR UPDATE", [str(p.id) ?? ""]);
      if (!was) raise("VARIANT_NOT_FOUND");
      const counted = int(p.counted);
      const delta = counted !== null ? counted - (await heldByOrders(conn, String(was.id))) - Number(was.stock) : (int(p.stock_change) ?? 0);
      if (delta) await moveStock(conn, { id: was.id, stock: Number(was.stock) }, delta, { reason: "correction", note: null, actor: actorId(ctx) });
      if (p.sku !== undefined && (await one(conn, "SELECT 1 AS x FROM product_variants WHERE sku = ? AND id <> ?", [p.sku, was.id]))) raise(`SKU_TAKEN:${String(p.sku)}`);
      const row = only(p, PACK_FIELDS);
      if (Object.keys(row).length) await updateRow(conn, "product_variants", String(was.id), row);
      touched.add(String(was.product_id));
    }
    if (touched.size) await exec(conn, `UPDATE products SET updated_at = CURRENT_TIMESTAMP(3) WHERE id IN (${[...touched].map(() => "?").join(", ")})`, [...touched]);
    return products.length + packs.length;
  });
}
