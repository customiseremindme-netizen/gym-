"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import { processAndStoreImage } from "@/lib/admin/media";
import { freeProductSlug, storeProduct } from "@/lib/admin/product-store";
import { categoryChoices, loadProductDraft, type CategoryChoice } from "@/lib/admin/products";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import type { Db } from "@/lib/db/client";
import type { Json } from "@/lib/db/database.types";
import { getReadyPool } from "@/lib/db/install";
import { all, one } from "@/lib/db/rpc/helpers";
import { lookFor } from "@/lib/design/tones";
import { sendBackInStock } from "@/lib/notifications/back-in-stock";
import { fetchPicture, MOST_BYTES } from "@/lib/photos/download";
import { blankProduct } from "@/lib/products/draft";
import { MAX_PACKS } from "@/lib/products/packs";
import { productSchema } from "@/lib/products/schema";
import { blankCategory, categorySchema } from "@/lib/products/shelves";
import { applySheet, categoryPath, columnLabel, type SheetProduct } from "@/lib/products/spreadsheet";
import { pluralize } from "@/lib/utils";
import { slugify } from "@/lib/validation/common";

export type Known = { products: Record<string, { title: string }>; skus: Record<string, { slug: string; title: string }> };

/** Which products and packs of a file are in the shop already. */
export async function checkImportAction(slugs: string[], skus: string[]): Promise<ActionResult<Known>> {
  return runAdminAction("products.write", async () => {
    const wanted = z.array(z.string().max(160)).max(5000).parse(slugs);
    const codes = z.array(z.string().max(100)).max(5000).parse(skus);
    const pool = await getReadyPool();
    const data: Known = { products: {}, skus: {} };
    for (let i = 0; i < wanted.length; i += 500) {
      const part = wanted.slice(i, i + 500);
      for (const r of await all(pool, `SELECT slug, title FROM products WHERE slug IN (${part.map(() => "?").join(", ")})`, part)) data.products[String(r.slug)] = { title: String(r.title) };
    }
    for (let i = 0; i < codes.length; i += 500) {
      const part = codes.slice(i, i + 500);
      const rows = await all(pool, `SELECT v.sku, p.slug, p.title FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.sku IN (${part.map(() => "?").join(", ")})`, part);
      for (const r of rows) data.skus[String(r.sku).toUpperCase()] = { slug: String(r.slug), title: String(r.title) };
    }
    return { ok: true, message: null, data };
  });
}

const cells = z.record(z.string().max(40), z.string().max(20_000));
const items = z
  .array(z.object({ line: z.number().int(), slug: z.string().max(160), title: z.string().max(400), cells, packs: z.array(z.object({ line: z.number().int(), cells })).max(MAX_PACKS, `A product can have ${MAX_PACKS} packs at most`) }))
  .min(1)
  .max(20);
const importOptions = z.object({ status: z.enum(["published", "draft"]), stock: z.boolean(), categories: z.boolean() });

export type ImportOptions = z.input<typeof importOptions>;
export type ImportResult = {
  line: number;
  title: string;
  id: string | null;
  how: "added" | "changed" | "same" | "failed";
  message: string | null;
  /** Pictures that still have to be copied from other websites. */
  pictures: string[];
};

/** Where the checks of a product complain, in the words of the spreadsheet. */
const FIELD_COLUMN: Record<string, string> = { amount: "content", unit: "content", lowAt: "low", slug: "slug" };

/** The category of this name, added if it doesn't exist yet and that is wanted. "" means: without. */
async function categoryFor(db: Db, path: string[], known: CategoryChoice[], add: boolean): Promise<string> {
  // One name alone can also be a category inside another one.
  if (path.length === 1) {
    const only = known.filter((c) => c.name.toLowerCase() === path[0]!.toLowerCase()).sort((a, b) => Number(!!a.parentId) - Number(!!b.parentId))[0];
    if (only) return only.id;
  }
  let parent: { id: string; name: string } | undefined;
  for (const name of path) {
    const above: string | null = parent?.id ?? null;
    let found = known.find((c) => c.name.toLowerCase() === name.toLowerCase() && c.parentId === above);
    if (!found) {
      if (!add) return above ?? "";
      const taken = new Set((await all(await getReadyPool(), "SELECT slug FROM categories")).map((r) => String(r.slug)));
      const base = slugify(name) || "category";
      let slug = base;
      for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
      const row = categorySchema.parse({ ...blankCategory(above ?? ""), name, slug, ...lookFor(name) });
      const id = check(await db.rpc("save_category", { p_id: null, p_category: row as unknown as Json }), `The category ${name} could not be added.`).data as string;
      found = { id, name, parentId: above, parent: parent?.name ?? null, active: true };
      known.push(found);
    }
    parent = found;
  }
  return parent?.id ?? "";
}

/** Adds or changes up to 20 products from a file. Each one is saved by itself: a mistake in one doesn't stop the others. */
export async function importProductsAction(batch: SheetProduct[], options: ImportOptions): Promise<ActionResult<ImportResult[]>> {
  return runAdminAction("products.write", async ({ db, access }) => {
    const wanted = items.parse(batch);
    const o = importOptions.parse(options);
    const [categories, pool] = await Promise.all([categoryChoices(), getReadyPool()]);
    const maySetStock = access.permissions.has("inventory.write");
    const results: ImportResult[] = [];
    let arrived = false;

    for (const item of wanted) {
      const failed = (message: string) => results.push({ line: item.line, title: item.title || item.slug, id: null, how: "failed", message, pictures: [] });
      try {
        const saved = await one(pool, "SELECT id FROM products WHERE slug = ?", [item.slug]);
        const source = saved ? await loadProductDraft(String(saved.id)) : null;
        if (!source && !item.title && !item.cells.title) {
          failed("There is no product with this web address, and a new one needs a name.");
          continue;
        }
        const path = item.cells.category ? categoryPath(item.cells.category) : undefined;
        if (path === null) {
          failed(`Line ${item.line}, Category: Use one or two levels, like “Spices > Whole spices”.`);
          continue;
        }
        const before = source?.draft ?? { ...blankProduct(), title: item.title };
        const applied = applySheet(before, !source, item, {
          status: o.status,
          stock: o.stock && maySetStock,
          opening: maySetStock,
          category: path ? await categoryFor(db, path, categories, o.categories) : undefined,
        });
        const { draft } = applied;
        if (applied.problems.length) {
          failed(applied.problems.map((p) => `Line ${p.line}, ${columnLabel(p.column)}: ${p.message}.`).join(" "));
          continue;
        }
        if (source && JSON.stringify(draft) === JSON.stringify(source.draft)) {
          results.push({ line: item.line, title: draft.title, id: source.id, how: "same", message: null, pictures: applied.fetch });
          continue;
        }
        // Pictures that are in this shop already bring their size along.
        for (const p of draft.pictures.filter((x) => !x.id && !x.width)) {
          const asset = await one(pool, "SELECT width, height, has_alpha FROM media_assets WHERE url = ? LIMIT 1", [p.url]);
          if (asset) Object.assign(p, { width: asset.width ? Number(asset.width) : null, height: asset.height ? Number(asset.height) : null, kind: Number(asset.has_alpha) ? "cutout" : "photo" });
        }
        const parsed = productSchema.parse({ ...draft, slug: draft.slug || (await freeProductSlug(draft.title)) });
        const done = await storeProduct(db, source?.id ?? null, parsed);
        arrived ||= done.stock_added;
        results.push({ line: item.line, title: parsed.title, id: done.id, how: source ? "changed" : "added", message: null, pictures: applied.fetch });
      } catch (error) {
        if (error instanceof z.ZodError) {
          failed(
            error.issues
              .slice(0, 5)
              .map((i) => {
                const [area, index, field] = i.path.map(String);
                const key = area === "packs" && field ? field : area!;
                return `${area === "packs" && index !== undefined && item.packs[Number(index)] ? `Line ${item.packs[Number(index)]!.line}, ` : ""}${columnLabel(FIELD_COLUMN[key] ?? key)}: ${i.message}.`;
              })
              .join(" "),
          );
        } else if (error instanceof UserFacingError) failed(error.message);
        else throw error;
      }
    }

    const kept = results.filter((r) => r.how === "added" || r.how === "changed");
    if (kept.length) {
      const added = kept.filter((r) => r.how === "added").length;
      await logAdminAction({
        action: "product.import",
        entityType: "product",
        summary: `Imported ${pluralize(kept.length, "product")} from a file${added ? ` (${added} new)` : ""}: ${kept
          .map((r) => r.title)
          .join(", ")
          .slice(0, 800)}`,
      });
      if (arrived) after(() => sendBackInStock());
      revalidateStorefront();
      revalidatePath("/admin/products", "layout");
    }
    return { ok: true, message: null, data: results };
  });
}

/** Copies up to four pictures from other websites to a product. Returns what went wrong, by address. */
export async function importPicturesAction(id: string, urls: string[]): Promise<ActionResult<{ added: number; problems: { url: string; message: string }[] }>> {
  return runAdminAction("products.write", async ({ db, user }) => {
    const product = z.uuid().parse(id);
    const wanted = z.array(z.string().max(2000)).min(1).max(4).parse(urls);
    const { data } = check(await db.from("products").select("id, title, product_images ( sort_order )").eq("id", product).maybeSingle());
    const saved = data as unknown as { title: string; product_images: { sort_order: number }[] } | null;
    if (!saved) throw new UserFacingError("This product was deleted in the meantime.");
    const answers = await Promise.all(
      wanted.map(async (url) => {
        try {
          return { url, picture: await processAndStoreImage(await fetchPicture(url), "products", { alt: saved.title, uploadedBy: user.id, maxBytes: MOST_BYTES }) };
        } catch (error) {
          if (error instanceof UserFacingError) return { url, message: error.message };
          throw error;
        }
      }),
    );
    let next = Math.max(-1, ...saved.product_images.map((i) => i.sort_order)) + 1;
    const rows = answers.flatMap((a) => ("picture" in a && a.picture ? [{ product_id: product, url: a.picture.url, alt: saved.title, kind: a.picture.hasAlpha ? "cutout" : "photo", width: a.picture.width, height: a.picture.height, sort_order: next++ }] : []));
    if (rows.length) {
      check(await db.from("product_images").insert(rows), "Could not save the pictures.");
      revalidateStorefront();
    }
    return { ok: true, message: null, data: { added: rows.length, problems: answers.flatMap((a) => ("message" in a && a.message ? [{ url: a.url, message: a.message }] : [])) } };
  });
}
