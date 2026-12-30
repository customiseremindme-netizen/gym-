import { z } from "zod";
import { rupeesToPaise } from "@/lib/money";
import { slugSchema } from "@/lib/validation/common";
import { FSSAI, GST_RATES, HSN, type ProductDraft } from "./draft";
import { makeSku, MAX_OPTIONS, MAX_PACKS, packTitle, pickedTexts } from "./packs";

/** Checks a product from the editor or a spreadsheet and turns it into what is saved. Pure, so it can be tested. */

const text = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer`);
const maybe = (max: number) => text(max).transform((v) => v || null);
const list = (max: number, count: number) =>
  z
    .array(text(max))
    .max(count)
    .transform((all) => all.filter((t, i) => t && all.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i));
const money = z.string().trim().max(20);
const count = (max: number) => z.number({ error: "Enter a number" }).int("Use a whole number").min(0, "This can't be below zero").max(max, "This number is too large");

export const SKU = /^[A-Za-z0-9._-]{2,64}$/;

const packSchema = z.object({
  key: z.string().max(60),
  id: z.uuid().nullable(),
  picks: z.array(z.string().max(60)).max(MAX_OPTIONS),
  price: money,
  mrp: money,
  cost: money,
  sku: z.string().trim().max(64).refine((v) => v === "" || SKU.test(v), "Use letters, numbers, dots and dashes, without spaces"),
  barcode: maybe(64),
  weight: count(100_000).nullable(),
  amount: count(1_000_000).nullable(),
  unit: z.enum(["", "g", "ml", "pc"]),
  tracked: z.boolean(),
  backorder: z.boolean(),
  lowAt: count(100_000).nullable(),
  stock: z.number({ error: "Enter a number" }).int("Use a whole number").min(-100_000).max(1_000_000, "This number is too large").nullable(),
  stockWas: z.number().int(),
  active: z.boolean(),
});

/** A picture that is already in this shop: uploaded, or delivered with it. */
const pictureUrl = z
  .string()
  .max(500)
  .regex(/^\/(?!\/)[A-Za-z0-9._/-]+$/, "Please upload this picture first");

const shape = z.object({
  title: text(160).min(2, "Enter the name of the product"),
  slug: slugSchema,
  status: z.enum(["draft", "published", "archived"]),
  short_description: maybe(400),
  description_md: z.string().max(20_000, "This text is too long"),
  category_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
  vendor: maybe(120),
  product_type: maybe(80),
  tags: list(40, 50),
  collections: z.array(z.uuid()).max(100),
  options: z
    .array(z.object({ key: z.string().max(60), name: text(40).min(1, "Give this option a name"), values: z.array(z.object({ key: z.string().max(60), text: text(60).min(1, "Enter a value") })).min(1).max(MAX_PACKS) }))
    .min(1)
    .max(MAX_OPTIONS),
  packs: z.array(packSchema).min(1, "Add at least one pack").max(MAX_PACKS, `A product can have ${MAX_PACKS} packs at most`),
  pictures: z
    .array(
      z.object({
        key: z.string().max(60),
        id: z.uuid().nullable(),
        url: pictureUrl,
        alt: text(240),
        kind: z.enum(["photo", "cutout"]),
        width: z.number().int().positive().nullable(),
        height: z.number().int().positive().nullable(),
        pack: z.string().max(60),
      }),
    )
    .max(30, "A product can have 30 pictures at most"),
  also_known_as: list(80, 20),
  ingredients: maybe(2000),
  allergens: maybe(1000),
  dietary_mark: z.enum(["", "veg", "non_veg"]).transform((v) => v || null),
  dietary: list(40, 20),
  nutrition: z.array(z.object({ nutrient: text(60), per_100g: text(40), per_serving: text(40), rda: text(20) })).max(40),
  nutrition_note: maybe(300),
  claims: z.array(z.object({ label: text(80), approved: z.boolean() })).max(20),
  certifications: z.array(z.object({ name: text(100), number: text(80), approved: z.boolean() })).max(20),
  attributes: z.array(z.object({ label: text(60), value: text(300) })).max(30),
  storage_instructions: maybe(1000),
  how_to_use: maybe(4000),
  shelf_life: maybe(200),
  shelf_life_approved: z.boolean(),
  origin_place: maybe(160),
  country_of_origin: text(80).transform((v) => v || "India"),
  manufacturer_info: maybe(600),
  fssai_license: z
    .string()
    .transform((v) => v.replace(/\s/g, ""))
    .refine((v) => v === "" || FSSAI.test(v), "An FSSAI licence number has 14 digits")
    .transform((v) => v || null),
  hsn_code: z
    .string()
    .transform((v) => v.replace(/\s/g, ""))
    .refine((v) => v === "" || HSN.test(v), "An HSN code has 4, 6 or 8 digits")
    .transform((v) => v || null),
  gst_rate: z
    .string()
    .trim()
    .refine((v) => v === "" || GST_RATES.some((r) => r.value === v), "Choose one of the GST rates")
    .transform((v) => (v === "" ? null : Number(v))),
  is_featured: z.boolean(),
  is_perishable: z.boolean(),
  pairs_with: z.array(z.uuid()).max(20, "Choose up to 20 products"),
  seo_title: maybe(160),
  seo_description: maybe(300),
});

export const productSchema = shape.superRefine((p, ctx) => {
  const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });

  const names = p.options.map((o) => o.name.toLowerCase());
  for (const [i, option] of p.options.entries()) {
    if (names.indexOf(option.name.toLowerCase()) !== i) bad(["options", i, "name"], "This option is there twice");
    const values = option.values.map((v) => v.text.toLowerCase());
    for (const [n, v] of values.entries()) if (values.indexOf(v) !== n) bad(["options", i, "values", n, "text"], "This value is there twice");
  }

  const skus = p.packs.map((v) => v.sku.toUpperCase());
  for (const [i, v] of p.packs.entries()) {
    const price = rupeesToPaise(v.price);
    const mrp = v.mrp === "" ? price : rupeesToPaise(v.mrp);
    if (v.price === "") {
      if (v.active) bad(["packs", i, "price"], "Enter the price");
    } else if (price === null) bad(["packs", i, "price"], "Enter an amount like 149 or 149.50");
    else if (price === 0 && v.active && p.status === "published") bad(["packs", i, "price"], "The price can't be zero");
    if (v.mrp !== "" && mrp === null) bad(["packs", i, "mrp"], "Enter an amount like 149 or 149.50");
    else if (price !== null && mrp !== null && mrp < price) bad(["packs", i, "mrp"], "The MRP can't be lower than the price");
    if (v.cost !== "" && rupeesToPaise(v.cost) === null) bad(["packs", i, "cost"], "Enter an amount like 99 or 99.50");
    if (v.sku && skus.indexOf(v.sku.toUpperCase()) !== i) bad(["packs", i, "sku"], "Another pack of this product has the same SKU");
    if (v.amount && !v.unit) bad(["packs", i, "unit"], "Choose the unit");
  }
  if (p.status === "published" && !p.packs.some((v) => v.active)) bad(["packs"], "Switch on at least one pack, so people can buy it");
});

export type ReadyProduct = z.output<typeof productSchema>;

/**
 * The rows to save. `taken` holds the SKUs of other products (in capitals): packs without
 * a SKU get a new one that is still free.
 */
export function toRows(p: ReadyProduct, taken: ReadonlySet<string>) {
  const { options, packs, pictures, collections, ...rest } = p;
  const used = new Set([...taken, ...packs.map((v) => v.sku.toUpperCase()).filter(Boolean)]);
  const rows = packs.map((v) => {
    const texts = pickedTexts(options, v.picks);
    const title = packTitle(texts).slice(0, 120);
    let sku = v.sku;
    if (!sku) {
      sku = makeSku(p.title, title, used);
      used.add(sku);
    }
    const price = rupeesToPaise(v.price) ?? 0;
    return {
      key: v.key,
      id: v.id,
      title,
      option1: texts[0] || null,
      option2: texts[1] || null,
      option3: texts[2] || null,
      sku,
      barcode: v.barcode,
      weight_grams: v.weight ?? 0,
      content_amount: v.amount || null,
      content_unit: v.amount ? v.unit || null : null,
      price_paise: price,
      mrp_paise: Math.max(price, rupeesToPaise(v.mrp) ?? price),
      cost_paise: rupeesToPaise(v.cost),
      track_stock: v.tracked,
      allow_backorder: v.backorder,
      low_stock_threshold: v.lowAt ?? 0,
      is_active: v.active,
      stock_change: v.tracked && v.stock !== null ? v.stock - v.stockWas : 0,
    };
  });
  return {
    product: {
      ...rest,
      option_names: options.map((o) => o.name),
      // Rows somebody started and left empty are dropped.
      nutrition: rest.nutrition.filter((n) => n.nutrient && (n.per_100g || n.per_serving)),
      claims: rest.claims.filter((c) => c.label),
      certifications: rest.certifications.filter((c) => c.name),
      attributes: rest.attributes.filter((a) => a.label && a.value),
    },
    packs: rows,
    pictures: pictures.map((i) => ({ id: i.id, url: i.url, alt: i.alt || p.title, kind: i.kind, width: i.width, height: i.height, pack: i.pack || null })),
    collections,
  };
}

export type ProductInput = ProductDraft;
