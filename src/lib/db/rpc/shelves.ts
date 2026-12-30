import type { Pool, PoolConnection } from "mysql2/promise";
import type { Permission } from "@/lib/auth/permissions";
import { q } from "../ddl";
import { raise, type DbContext } from "../rest/context";
import { prepareUpdate } from "../rows";
import { TABLES } from "../schema";
import { all, exec, insertRow, one, requirePerm, str, tx } from "./helpers";
import { movedTo } from "./products";

/** Categories and collections: where products are found in the shop. */

const COLLECTION_FIELDS = ["title", "slug", "description_md", "image_url", "image_alt", "tone", "kind", "match_mode", "rules", "sort_by", "is_active", "seo_title", "seo_description"];
const CATEGORY_FIELDS = ["parent_id", "name", "slug", "local_name", "description", "image_url", "image_alt", "tone", "pattern", "is_active", "show_in_menu", "seo_title", "seo_description"];

const only = (row: Record<string, unknown>, fields: string[]) => Object.fromEntries(fields.filter((f) => row[f] !== undefined).map((f) => [f, row[f]]));

/** Writes one row and returns its id. An address that changed sends visitors on to the new one. */
async function save(conn: PoolConnection, table: "collections" | "categories", path: string, id: string | null, input: Record<string, unknown>, fresh: () => Promise<Record<string, unknown>>): Promise<string> {
  const slug = String(input.slug ?? "");
  const was = id ? await one(conn, `SELECT id, slug FROM ${q(table)} WHERE id = ? FOR UPDATE`, [id]) : undefined;
  if (id && !was) raise("NOT_FOUND");
  if (await one(conn, `SELECT 1 AS x FROM ${q(table)} WHERE slug = ? AND id <> ?`, [slug, id ?? ""])) raise("SLUG_TAKEN");
  if (!was) return String(await insertRow(conn, table, { ...input, ...(await fresh()) }));
  const row = prepareUpdate(table, TABLES[table]!, input);
  const cols = Object.keys(row);
  await exec(conn, `UPDATE ${q(table)} SET ${[...cols.map((c) => `${q(c)} = ?`), "updated_at = CURRENT_TIMESTAMP(3)"].join(", ")} WHERE id = ?`, [...cols.map((c) => row[c]), was.id]);
  if (was.slug !== slug) await movedTo(conn, `${path}/${was.slug}`, `${path}/${slug}`);
  return String(was.id);
}

/** Creates or changes a collection. `p_products`: the hand-picked products in order. */
export async function save_collection(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "products.write");
  const input = only((args.p_collection ?? {}) as Record<string, unknown>, COLLECTION_FIELDS);
  const products = Array.isArray(args.p_products) ? [...new Set(args.p_products.map(String))] : [];
  return tx(pool, async (conn) => {
    const id = await save(conn, "collections", "/collections", str(args.p_id) ?? null, input, async () => ({
      sort_order: Number((await one(conn, "SELECT COALESCE(MAX(sort_order), 0) + 10 AS n FROM collections"))?.n ?? 10),
    }));
    await exec(conn, "DELETE FROM collection_products WHERE collection_id = ?", [id]);
    const known = products.length ? new Set((await all(conn, `SELECT id FROM products WHERE id IN (${products.map(() => "?").join(", ")})`, products)).map((r) => String(r.id))) : new Set<string>();
    let position = 0;
    for (const p of products) if (known.has(p)) await insertRow(conn, "collection_products", { collection_id: id, product_id: p, position: position++ });
    return id;
  });
}

/** Creates or changes a category. Categories have two levels: departments, and shelves inside them. */
export async function save_category(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "products.write");
  const input = only((args.p_category ?? {}) as Record<string, unknown>, CATEGORY_FIELDS);
  const id = str(args.p_id) ?? null;
  const parent = str(input.parent_id) ?? null;
  return tx(pool, async (conn) => {
    if (parent) {
      const above = await one(conn, "SELECT id, parent_id FROM categories WHERE id = ?", [parent]);
      if (!above || above.parent_id || parent === id) raise("INVALID_PARENT");
      if (id && (await one(conn, "SELECT 1 AS x FROM categories WHERE parent_id = ? LIMIT 1", [id]))) raise("HAS_CHILDREN");
    }
    const last = async () => Number((await one(conn, "SELECT COALESCE(MAX(sort_order), 0) + 10 AS n FROM categories WHERE parent_id <=> ? AND id <> ?", [parent, id ?? ""]))?.n ?? 10);
    // In another department it goes to the end of the row.
    const was = id ? await one(conn, "SELECT parent_id FROM categories WHERE id = ?", [id]) : undefined;
    const saved = await save(conn, "categories", "/categories", id, { ...input, parent_id: parent }, async () => ({ sort_order: await last() }));
    if (was && (was.parent_id ?? null) !== parent) await exec(conn, "UPDATE categories SET sort_order = ? WHERE id = ?", [await last(), saved]);
    return saved;
  });
}

/** Deletes a category. Its products move to another one, or stay without. */
export async function delete_category(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "products.write");
  const id = str(args.p_id) ?? "";
  const to = str(args.p_move_to) ?? null;
  return tx(pool, async (conn) => {
    const row = await one(conn, "SELECT c.id, c.slug, m.slug AS parent FROM categories c LEFT JOIN categories m ON m.id = c.parent_id WHERE c.id = ? FOR UPDATE", [id]);
    if (!row) raise("NOT_FOUND");
    if (await one(conn, "SELECT 1 AS x FROM categories WHERE parent_id = ? LIMIT 1", [id])) raise("HAS_CHILDREN");
    const target = to ? await one(conn, "SELECT id, slug FROM categories WHERE id = ? AND id <> ?", [to, id]) : undefined;
    if (to && !target) raise("INVALID_TARGET");
    const { affectedRows } = await exec(conn, "UPDATE products SET category_id = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE category_id = ?", [target?.id ?? null, id]);
    await exec(conn, "DELETE FROM categories WHERE id = ?", [id]);
    const next = target?.slug ?? row.parent;
    await movedTo(conn, `/categories/${row.slug}`, next ? `/categories/${next}` : "/shop");
    return affectedRows;
  });
}

const SORTABLE: Record<string, Permission> = { categories: "products.write", collections: "products.write", faqs: "content.write" };

/** Puts rows in the given order. */
export async function set_order(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  const table = String(args.p_table ?? "");
  if (!Object.hasOwn(SORTABLE, table)) raise("INVALID_TABLE");
  requirePerm(ctx, SORTABLE[table]!);
  const ids = Array.isArray(args.p_ids) ? args.p_ids.map(String) : [];
  return tx(pool, async (conn) => {
    for (const [i, id] of ids.entries()) await exec(conn, `UPDATE ${q(table)} SET sort_order = ? WHERE id = ?`, [(i + 1) * 10, id]);
    return ids.length;
  });
}
