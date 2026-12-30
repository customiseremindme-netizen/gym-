"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import type { Json } from "@/lib/db/database.types";
import { getReadyPool } from "@/lib/db/install";
import { all } from "@/lib/db/rpc/helpers";
import { categorySchema, collectionSchema, type CategoryDraft, type CollectionDraft } from "@/lib/products/shelves";
import { pluralize } from "@/lib/utils";
import { slugify } from "@/lib/validation/common";

/** Saving categories and collections. */

const idList = z.array(z.uuid()).min(1).max(500);
const fail = (path: string, message: string) => new z.ZodError([{ code: "custom", path: [path], message, input: "" }]);

async function freeSlug(table: "categories" | "collections", wanted: string): Promise<string> {
  const base = (slugify(wanted) || "page").slice(0, 110);
  const rows = await all(await getReadyPool(), `SELECT slug FROM ${table} WHERE slug = ? OR slug LIKE ?`, [base, `${base}-%`]);
  const taken = new Set(rows.map((r) => String(r.slug)));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

function refused(message: string, what: string): Error | null {
  if (message.includes("SLUG_TAKEN")) return fail("slug", `Another ${what} has this web address already`);
  if (message.includes("NOT_FOUND")) return new UserFacingError(`This ${what} was deleted in the meantime.`);
  if (message.includes("INVALID_PARENT")) return fail("parent_id", "Choose a main category");
  if (message.includes("HAS_CHILDREN")) return fail("parent_id", "It has categories of its own, so it has to stay a main category");
  return null;
}

const changed = () => {
  revalidateStorefront();
  revalidatePath("/admin/products", "layout");
};

export async function saveCollectionAction(id: string | null, draft: CollectionDraft): Promise<ActionResult<{ id: string }>> {
  return runAdminAction("products.write", async ({ db }) => {
    const wanted = id === null ? null : z.uuid().parse(id);
    const { row, products } = collectionSchema.parse({ ...draft, slug: draft.slug.trim() || (await freeSlug("collections", draft.title)) });
    const answer = await db.rpc("save_collection", { p_id: wanted, p_collection: row as unknown as Json, p_products: products });
    if (answer.error) throw refused(answer.error.message, "collection") ?? new Error(answer.error.message);
    const saved = check(answer).data as string;
    await logAdminAction({ action: wanted ? "collection.save" : "collection.create", entityType: "collection", entityId: saved, summary: `${wanted ? "Changed" : "Added"} the collection ${row.title}` });
    changed();
    return { ok: true, message: wanted ? "Collection saved." : "Collection added.", data: { id: saved } };
  });
}

export async function showCollectionsAction(show: boolean, ids: string[]): Promise<ActionResult> {
  return runAdminAction("products.write", async ({ db }) => {
    const wanted = idList.parse(ids);
    check(await db.from("collections").update({ is_active: show }).in("id", wanted));
    await logAdminAction({ action: "collection.show", entityType: "collection", summary: `${show ? "Showed" : "Hid"} ${pluralize(wanted.length, "collection")}` });
    changed();
    return { ok: true, message: `${pluralize(wanted.length, "collection")} ${show ? "shown in the shop" : "hidden from the shop"}.` };
  });
}

export async function deleteCollectionsAction(ids: string[]): Promise<ActionResult> {
  return runAdminAction("products.write", async ({ db }) => {
    const wanted = idList.parse(ids);
    const { data } = check(await db.from("collections").select("id, title").in("id", wanted));
    check(await db.from("collections").delete().in("id", wanted));
    const titles = (data ?? []).map((c) => c.title);
    await logAdminAction({ action: "collection.delete", entityType: "collection", summary: `Deleted ${titles.length === 1 ? `the collection ${titles[0]}` : `${titles.length} collections: ${titles.slice(0, 10).join(", ")}`}` });
    changed();
    return { ok: true, message: titles.length === 1 ? `${titles[0]} was deleted.` : `${titles.length} collections were deleted.` };
  });
}

export async function saveCategoryAction(id: string | null, draft: CategoryDraft): Promise<ActionResult<{ id: string }>> {
  return runAdminAction("products.write", async ({ db }) => {
    const wanted = id === null ? null : z.uuid().parse(id);
    const row = categorySchema.parse({ ...draft, slug: draft.slug.trim() || (await freeSlug("categories", draft.name)) });
    const answer = await db.rpc("save_category", { p_id: wanted, p_category: row as unknown as Json });
    if (answer.error) throw refused(answer.error.message, "category") ?? new Error(answer.error.message);
    const saved = check(answer).data as string;
    await logAdminAction({ action: wanted ? "category.save" : "category.create", entityType: "category", entityId: saved, summary: `${wanted ? "Changed" : "Added"} the category ${row.name}` });
    changed();
    return { ok: true, message: wanted ? "Category saved." : "Category added.", data: { id: saved } };
  });
}

export async function deleteCategoryAction(id: string, name: string, moveTo: string): Promise<ActionResult> {
  return runAdminAction("products.write", async ({ db }) => {
    const answer = await db.rpc("delete_category", { p_id: z.uuid().parse(id), p_move_to: moveTo ? z.uuid().parse(moveTo) : null });
    if (answer.error?.message.includes("HAS_CHILDREN")) throw new UserFacingError("Delete or move the categories inside it first.");
    if (answer.error?.message.includes("NOT_FOUND")) return { ok: true, message: "This category was deleted already." };
    const moved = check(answer).data as number;
    await logAdminAction({ action: "category.delete", entityType: "category", entityId: id, summary: `Deleted the category ${name.slice(0, 80)}${moved ? ` (${pluralize(moved, "product")} ${moveTo ? "moved" : "without a category now"})` : ""}` });
    changed();
    return { ok: true, message: `${name.slice(0, 80)} was deleted.${moved ? ` ${pluralize(moved, "product")} ${moveTo ? "moved" : moved === 1 ? "has no category now" : "have no category now"}.` : ""}` };
  });
}

/** The order of the categories in the menu and on the homepage. */
export async function orderCategoriesAction(ids: string[]): Promise<ActionResult> {
  return runAdminAction("products.write", async ({ db }) => {
    check(await db.rpc("set_order", { p_table: "categories", p_ids: idList.parse(ids) }));
    changed();
    return { ok: true, message: "New order saved." };
  });
}
