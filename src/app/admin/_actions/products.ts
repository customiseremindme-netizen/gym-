"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { runAdminAction, UserFacingError, check, type ActionResult } from "@/lib/admin/action";
import { fieldError, freeProductSlug, storeProduct } from "@/lib/admin/product-store";
import { loadProductDraft } from "@/lib/admin/products";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import type { Json } from "@/lib/db/database.types";
import { rupeesToPaise } from "@/lib/money";
import { sendBackInStock } from "@/lib/notifications/back-in-stock";
import { GST_RATES, HSN, STATUS_LABELS, type ProductDraft, type ProductStatus } from "@/lib/products/draft";
import { productSchema, SKU } from "@/lib/products/schema";
import { pluralize } from "@/lib/utils";

const idList = z.array(z.uuid()).min(1, "Choose at least one product").max(250);

const changed = (id?: string) => {
  revalidateStorefront();
  revalidatePath("/admin/products", "layout");
  if (id) revalidatePath(`/admin/products/${id}`);
};

export async function saveProductAction(id: string | null, draft: ProductDraft): Promise<ActionResult<{ id: string; slug: string }>> {
  return runAdminAction("products.write", async ({ db }) => {
    const wanted = id === null ? null : z.uuid().parse(id);
    const slug = draft.slug.trim() || (await freeProductSlug(draft.title));
    const ready = productSchema.parse({ ...draft, slug });
    const saved = await storeProduct(db, wanted, ready);
    await logAdminAction({
      action: wanted ? "product.save" : "product.create",
      entityType: "product",
      entityId: saved.id,
      summary: `${wanted ? "Changed" : "Added"} the product ${ready.title}${wanted && saved.status_was !== ready.status ? ` (now ${STATUS_LABELS[ready.status].toLowerCase()})` : ""}`,
    });
    if (saved.stock_added) after(() => sendBackInStock());
    changed(saved.id);
    return { ok: true, message: wanted ? "Product saved." : ready.status === "published" ? "Product added. It's in the shop now." : "Product added as a draft.", data: { id: saved.id, slug: saved.slug } };
  });
}

/** A copy to start a similar product from: a draft without stock, with its own web address and SKUs. */
export async function duplicateProductAction(id: string, title: string, withPictures: boolean): Promise<ActionResult<{ id: string }>> {
  return runAdminAction("products.write", async ({ db }) => {
    const source = await loadProductDraft(z.uuid().parse(id));
    if (!source) throw new UserFacingError("This product was deleted in the meantime.");
    const name = z.string().trim().min(2, "Enter a name").max(160).parse(title);
    const keep = new Map(source.draft.packs.map((p) => [p.key, p.key]));
    const ready = productSchema.parse({
      ...source.draft,
      title: name,
      slug: await freeProductSlug(name),
      status: "draft",
      is_featured: false,
      seo_title: "",
      packs: source.draft.packs.map((p) => ({ ...p, id: null, sku: "", barcode: "", stock: 0, stockWas: 0 })),
      pictures: withPictures ? source.draft.pictures.map((p) => ({ ...p, id: null, pack: keep.get(p.pack) ?? "" })) : [],
    });
    const saved = await storeProduct(db, null, ready);
    await logAdminAction({ action: "product.duplicate", entityType: "product", entityId: saved.id, summary: `Copied ${source.draft.title} as ${name}` });
    changed();
    return { ok: true, message: "Copied. The copy is a draft: customers don't see it yet.", data: { id: saved.id } };
  });
}

export async function setProductStatusAction(status: ProductStatus, ids: string[]): Promise<ActionResult> {
  return runAdminAction("products.write", async ({ db }) => {
    const wanted = idList.parse(ids);
    const to = z.enum(["draft", "published", "archived"]).parse(status);
    const { data } = check(await db.from("products").select("id, title, status, product_variants ( price_paise, is_active )").in("id", wanted));
    const rows = (data ?? []) as unknown as { id: string; title: string; status: string; product_variants: { price_paise: number; is_active: boolean }[] }[];
    // Nothing without a price goes on sale.
    const unready = to === "published" ? rows.filter((p) => !p.product_variants.some((v) => v.is_active && v.price_paise > 0)) : [];
    const ready = rows.filter((p) => !unready.includes(p) && p.status !== to);
    if (ready.length) check(await db.rpc("change_products", { p_products: ready.map((p) => ({ id: p.id, status: to })) as unknown as Json, p_packs: [] }));
    if (!ready.length && unready.length) {
      return { ok: false, message: unready.length === 1 ? `${unready[0]!.title} has no pack with a price yet.` : `${unready.length} products have no pack with a price yet.` };
    }
    await logAdminAction({
      action: "product.status",
      entityType: "product",
      entityId: ready.length === 1 ? ready[0]!.id : null,
      summary: `Set ${ready.length === 1 ? ready[0]!.title : pluralize(ready.length, "product")} to ${STATUS_LABELS[to].toLowerCase()}`,
    });
    changed();
    const what = ready.length === 1 ? `${ready[0]!.title} is ${STATUS_LABELS[to].toLowerCase()} now.` : `${pluralize(ready.length, "product")} ${ready.length === 1 ? "is" : "are"} ${STATUS_LABELS[to].toLowerCase()} now.`;
    return { ok: true, message: `${what}${unready.length ? ` Skipped without a price: ${unready.map((p) => p.title).slice(0, 3).join(", ")}${unready.length > 3 ? " …" : ""}.` : ""}` };
  });
}

export async function tagProductsAction(add: boolean, ids: string[], tag: string): Promise<ActionResult> {
  return runAdminAction("products.write", async ({ db }) => {
    const wanted = idList.parse(ids);
    const name = z.string().trim().min(1, "Enter a tag").max(40, "Use 40 characters or fewer").parse(tag);
    const same = (t: string) => t.toLowerCase() === name.toLowerCase();
    const { data } = check(await db.from("products").select("id, tags").in("id", wanted));
    const rows = (data ?? [])
      .map((p) => ({ id: p.id, before: p.tags ?? [], tags: add ? [...(p.tags ?? []).filter((t) => !same(t)), name].slice(0, 50) : (p.tags ?? []).filter((t) => !same(t)) }))
      .filter((p) => JSON.stringify(p.before) !== JSON.stringify(p.tags));
    if (rows.length) check(await db.rpc("change_products", { p_products: rows.map(({ id, tags }) => ({ id, tags })) as unknown as Json, p_packs: [] }));
    await logAdminAction({ action: "product.tag", entityType: "product", summary: `${add ? "Added" : "Removed"} the tag ${name} on ${pluralize(rows.length, "product")}` });
    changed();
    if (!rows.length) return { ok: true, message: add ? "These products have this tag already." : "None of these products has this tag." };
    return { ok: true, message: `Tag ${add ? "added to" : "removed from"} ${pluralize(rows.length, "product")}.` };
  });
}

/** Deletes products for good. Orders keep the name, price and picture of what was bought. */
export async function deleteProductsAction(ids: string[]): Promise<ActionResult> {
  return runAdminAction("products.write", async ({ db }) => {
    const wanted = idList.parse(ids);
    const { data } = check(await db.from("products").select("id, title").in("id", wanted));
    const rows = data ?? [];
    if (!rows.length) return { ok: true, message: "These products were deleted already." };
    check(await db.from("products").delete().in("id", rows.map((p) => p.id)), "Could not delete these products.");
    await logAdminAction({
      action: "product.delete",
      entityType: "product",
      entityId: rows.length === 1 ? rows[0]!.id : null,
      summary: `Deleted ${rows
        .map((p) => p.title)
        .join(", ")
        .slice(0, 900)}`,
    });
    changed();
    return { ok: true, message: rows.length === 1 ? `${rows[0]!.title} is deleted.` : `${rows.length} products are deleted.` };
  });
}

// ------------------------------------------------------------ many at once
const amount = z.string().trim().max(20);
const productChange = z.object({
  id: z.uuid(),
  title: z.string().trim().min(2, "Enter a name").max(160).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  category_id: z
    .union([z.literal(""), z.uuid()])
    .transform((v) => v || null)
    .optional(),
  vendor: z
    .string()
    .trim()
    .max(120)
    .transform((v) => v || null)
    .optional(),
  product_type: z
    .string()
    .trim()
    .max(80)
    .transform((v) => v || null)
    .optional(),
  tags: z.array(z.string().trim().min(1).max(40, "Use 40 characters or fewer for each tag")).max(50, "Use up to 50 tags").optional(),
  is_featured: z.boolean().optional(),
  hsn_code: z
    .string()
    .trim()
    .refine((v) => v === "" || HSN.test(v), "An HSN code has 4, 6 or 8 digits")
    .transform((v) => v || null)
    .optional(),
  gst_rate: z
    .string()
    .refine((v) => v === "" || GST_RATES.some((r) => r.value === v), "Choose one of the GST rates")
    .transform((v) => (v === "" ? null : Number(v)))
    .optional(),
});
const packChange = z.object({
  id: z.uuid(),
  price: amount.optional(),
  mrp: amount.optional(),
  cost: amount.optional(),
  sku: z.string().trim().regex(SKU, "Use letters, numbers, dots and dashes, without spaces").optional(),
  barcode: z
    .string()
    .trim()
    .max(64)
    .transform((v) => v || null)
    .optional(),
  weight: z.number({ error: "Enter a number" }).int("Use a whole number").min(0, "This can't be below zero").max(100_000, "This number is too large").nullable().optional(),
  lowAt: z.number({ error: "Enter a number" }).int("Use a whole number").min(0, "This can't be below zero").max(100_000).nullable().optional(),
  /** The packs that can be sold, and what this number was when the page was opened: only the difference counts. */
  stock: z.number({ error: "Enter a number" }).int("Use a whole number").min(-100_000).max(1_000_000, "This number is too large").optional(),
  stockWas: z.number().int().optional(),
  /** What was counted on the shelf. */
  shelf: z.number({ error: "Enter a number" }).int("Use a whole number").min(0, "This can't be below zero").max(1_000_000, "This number is too large").optional(),
});
export type ProductChange = z.input<typeof productChange>;
export type PackChange = z.input<typeof packChange>;

/** Saves the spreadsheet-like editor. Error paths are "products.<id>.<field>" and "packs.<id>.<field>". */
export async function saveManyProductsAction(changes: { products: ProductChange[]; packs: PackChange[] }): Promise<ActionResult> {
  return runAdminAction(["products.write", "inventory.write"], async ({ db, access }) => {
    const issues: { path: string[]; message: string }[] = [];
    const products: z.output<typeof productChange>[] = [];
    for (const row of z.array(z.unknown()).max(250).parse(changes.products)) {
      const parsed = productChange.safeParse(row);
      if (parsed.success) products.push(parsed.data);
      else for (const i of parsed.error.issues) issues.push({ path: ["products", String((row as { id?: string }).id), ...i.path.map(String)], message: i.message });
    }
    const packs: z.output<typeof packChange>[] = [];
    for (const row of z.array(z.unknown()).max(2000).parse(changes.packs)) {
      const parsed = packChange.safeParse(row);
      if (parsed.success) packs.push(parsed.data);
      else for (const i of parsed.error.issues) issues.push({ path: ["packs", String((row as { id?: string }).id), ...i.path.map(String)], message: i.message });
    }

    const counted = packs.filter((p) => p.shelf !== undefined || p.stock !== undefined);
    if (counted.length && !access.permissions.has("inventory.write")) throw new UserFacingError("You may not change the stock. Leave the stock as it is, or ask the owner.");
    if ((products.length || packs.some((p) => Object.keys(p).some((k) => !["id", "stock", "stockWas", "shelf"].includes(k)))) && !access.permissions.has("products.write")) throw new UserFacingError("You may only change the stock.");

    const { data } = packs.length ? check(await db.from("product_variants").select("id, sku, price_paise, mrp_paise").in("id", packs.map((p) => p.id))) : { data: [] };
    const now = new Map((data ?? []).map((v) => [v.id, v]));
    const rows = packs.flatMap((p) => {
      const saved = now.get(p.id);
      if (!saved) throw new UserFacingError("Somebody deleted one of these packs in the meantime. Please open the page again.");
      const bad = (field: string, message: string) => issues.push({ path: ["packs", p.id, field], message });
      const price = p.price === undefined ? saved.price_paise : rupeesToPaise(p.price);
      if (price === null) bad("price", "Enter an amount like 149");
      // An emptied MRP means: no price struck through. An untouched one that was equal to the price follows it.
      const follows = p.mrp === undefined && saved.mrp_paise === saved.price_paise;
      const mrp = p.mrp === "" || follows ? price : p.mrp === undefined ? saved.mrp_paise : rupeesToPaise(p.mrp);
      if (mrp === null) bad("mrp", "Enter an amount like 149");
      else if (price !== null && mrp < price) bad("mrp", "The MRP can't be lower than the price");
      const cost = p.cost === undefined ? undefined : p.cost === "" ? null : rupeesToPaise(p.cost);
      if (p.cost && cost === null) bad("cost", "Enter an amount like 99");
      return [
        {
          id: p.id,
          ...(p.price !== undefined || p.mrp !== undefined ? { price_paise: price ?? 0, mrp_paise: mrp ?? 0 } : {}),
          ...(p.shelf !== undefined ? { counted: p.shelf } : p.stock !== undefined ? { stock_change: p.stock - (p.stockWas ?? p.stock) } : {}),
          ...(cost !== undefined ? { cost_paise: cost } : {}),
          ...(p.sku !== undefined && p.sku !== saved.sku ? { sku: p.sku } : {}),
          ...(p.barcode !== undefined ? { barcode: p.barcode } : {}),
          ...(p.weight !== undefined ? { weight_grams: p.weight ?? 0 } : {}),
          ...(p.lowAt !== undefined ? { low_stock_threshold: p.lowAt ?? 0 } : {}),
        },
      ];
    });
    if (issues.length) throw new z.ZodError(issues.map((i) => ({ code: "custom" as const, input: "", ...i })));
    if (!products.length && !rows.length) return { ok: true, message: "Nothing has changed." };

    const { error } = await db.rpc("change_products", { p_products: products as unknown as Json, p_packs: rows as unknown as Json });
    if (error?.message.startsWith("SKU_TAKEN")) {
      const sku = error.message.split(":")[1] ?? "";
      const row = rows.find((r) => r.sku === sku);
      throw fieldError(`packs.${row?.id ?? ""}.sku`, `The SKU ${sku} is used already`);
    }
    check({ error, data: null }, "Could not save these changes.");
    const what = [products.length ? pluralize(products.length, "product") : "", rows.length ? pluralize(rows.length, "pack") : ""].filter(Boolean).join(" and ");
    await logAdminAction({ action: counted.length === packs.length && !products.length ? "stock.count" : "product.bulk", entityType: "product", summary: counted.length === packs.length && !products.length ? `Counted the stock of ${what}` : `Changed ${what} in the bulk editor` });
    if (counted.length) after(() => sendBackInStock());
    changed();
    return { ok: true, message: "Saved." };
  });
}
