import { rupeesToPaise } from "@/lib/money";
import { slugify } from "@/lib/validation/common";
import { GST_RATES, HSN, type PictureDraft, type ProductDraft, type ProductStatus } from "./draft";
import { emptyPack, freshKey, guessWeight, pickedTexts, readContent, type PackDraft, type Unit } from "./packs";

/**
 * Products as a spreadsheet: one line per pack. Files exported here, simple lists made by hand and
 * product exports of Shopify can be read. Pure functions, used by the browser (preview), the server
 * and the tests.
 */

type Kind = "text" | "money" | "count" | "stock" | "yes" | "status" | "list" | "weight" | "content" | "gst" | "hsn" | "mark" | "pictures" | "barcode" | "html";
type Column = { key: string; label: string; on: "product" | "pack"; kind: Kind; about: string; /** Other headings that mean the same. */ also?: string[] };

const option = (n: 1 | 2 | 3): Column[] => [
  { key: `option${n}_name`, label: `Option ${n} name`, on: "product", kind: "text", about: n === 1 ? "What customers choose, like “Pack size”." : "Only if there is something more to choose, like “Grind”.", also: [`option${n} name`] },
  { key: `option${n}`, label: `Option ${n} value`, on: "pack", kind: "text", about: n === 1 ? "The pack, like “500 g”. Use one line for each pack." : "Like “Coarse”.", also: [`option${n} value`, ...(n === 1 ? ["pack", "pack size", "size", "variant", "packing"] : [])] },
];

export const SHEET_COLUMNS: Column[] = [
  { key: "slug", label: "Web address", on: "product", kind: "text", about: "The last part of the product's address, like “wild-honey”. A product with this address is changed, otherwise a new one is added. You can leave it empty.", also: ["handle", "url handle", "slug", "address"] },
  { key: "title", label: "Name", on: "product", kind: "text", about: "The name of the product. Needed for new products.", also: ["title", "product", "product name", "product title", "item", "item name"] },
  { key: "status", label: "Status", on: "product", kind: "status", about: "Active, draft or archived.", also: ["published", "published on online store"] },
  { key: "category", label: "Category", on: "product", kind: "text", about: "Like “Spices & Masalas > Whole Spices”.", also: ["categories"] },
  { key: "vendor", label: "Brand", on: "product", kind: "text", about: "The brand or the farm.", also: ["vendor", "farm"] },
  { key: "product_type", label: "Type", on: "product", kind: "text", about: "What it is, for your own sorting.", also: ["product type"] },
  { key: "tags", label: "Tags", on: "product", kind: "list", about: "Several with commas between them." },
  { key: "short_description", label: "Short text", on: "product", kind: "text", about: "One or two sentences next to the price.", also: ["short description", "summary"] },
  { key: "description_md", label: "Description", on: "product", kind: "html", about: "The long text.", also: ["body (html)", "body html", "long description"] },
  ...option(1),
  ...option(2),
  ...option(3),
  { key: "sku", label: "SKU", on: "pack", kind: "text", about: "Your own code for this pack. Left empty, one is made.", also: ["variant sku", "item code", "product code", "code"] },
  { key: "barcode", label: "Barcode", on: "pack", kind: "barcode", about: "The number under the barcode.", also: ["variant barcode", "ean", "gtin", "upc"] },
  { key: "price", label: "Price", on: "pack", kind: "money", about: "What customers pay, in rupees, with GST.", also: ["variant price", "selling price", "rate", "price (inr)"] },
  { key: "mrp", label: "MRP", on: "pack", kind: "money", about: "Only if it's higher than the price.", also: ["variant compare at price", "compare at price", "compare-at price"] },
  { key: "cost", label: "Cost", on: "pack", kind: "money", about: "What you pay for it. Customers never see this.", also: ["cost per item", "cost price", "purchase price"] },
  { key: "stock", label: "Stock", on: "pack", kind: "stock", about: "How many packs can be sold.", also: ["variant inventory qty", "inventory quantity", "quantity", "qty", "can be sold", "opening stock"] },
  { key: "tracked", label: "Count stock", on: "pack", kind: "yes", about: "Yes, or no if you never run out.", also: ["variant inventory tracker", "inventory tracker"] },
  { key: "backorder", label: "Sell when sold out", on: "pack", kind: "yes", about: "Yes or no.", also: ["variant inventory policy", "continue selling when out of stock"] },
  { key: "low", label: "Warn me at", on: "pack", kind: "count", about: "You see a note when the stock falls to this number.", also: ["low stock", "reorder level", "warn at"] },
  { key: "weight", label: "Weight in grams", on: "pack", kind: "weight", about: "Weight of the parcel, for delivery prices.", also: ["variant grams", "weight value (grams)", "weight", "weight (g)", "weight (grams)"] },
  { key: "content", label: "Content", on: "pack", kind: "content", about: "What is inside, like “500 g” or “1 litre”, for the price per kg or litre.", also: ["net weight", "net quantity", "net content"] },
  { key: "active", label: "Pack on sale", on: "pack", kind: "yes", about: "Yes or no." },
  { key: "pictures", label: "Pictures", on: "product", kind: "pictures", about: "Web addresses of pictures, starting with https://, with spaces between them.", also: ["image src", "product image url", "images", "image", "picture", "photo", "photos", "image url"] },
  { key: "hsn_code", label: "HSN code", on: "product", kind: "hsn", about: "4, 6 or 8 digits.", also: ["hsn", "hsn/sac"] },
  { key: "gst_rate", label: "GST rate", on: "product", kind: "gst", about: "The percentage, like 5.", also: ["gst", "gst %", "gst (%)", "tax rate"] },
  { key: "origin_place", label: "Grown or made in", on: "product", kind: "text", about: "Like “Wayanad, Kerala”.", also: ["place of origin", "origin", "region"] },
  { key: "country_of_origin", label: "Country of origin", on: "product", kind: "text", about: "Like “India”.", also: ["country"] },
  { key: "ingredients", label: "Ingredients", on: "product", kind: "text", about: "As printed on the pack." },
  { key: "allergens", label: "Allergens", on: "product", kind: "text", about: "As printed on the pack.", also: ["allergen information"] },
  { key: "dietary_mark", label: "Veg mark", on: "product", kind: "mark", about: "Veg or non-veg.", also: ["veg/non-veg", "veg or non-veg", "veg"] },
  { key: "dietary", label: "Suitable for", on: "product", kind: "list", about: "Like “Vegan, Gluten-free”." },
  { key: "storage_instructions", label: "Storage", on: "product", kind: "text", about: "How to keep it.", also: ["storage instructions"] },
  { key: "how_to_use", label: "How to use", on: "product", kind: "text", about: "How to cook or use it.", also: ["directions", "usage"] },
  { key: "shelf_life", label: "Shelf life", on: "product", kind: "text", about: "Like “6 months from packing”." },
  { key: "fssai_license", label: "FSSAI licence", on: "product", kind: "text", about: "The 14 digits of the maker or packer.", also: ["fssai", "fssai no", "fssai license"] },
  { key: "manufacturer_info", label: "Made or packed by", on: "product", kind: "text", about: "Name and address.", also: ["manufacturer", "packed by"] },
  { key: "is_featured", label: "Featured", on: "product", kind: "yes", about: "Yes puts it on the homepage." },
  { key: "is_perishable", label: "Fresh", on: "product", kind: "yes", about: "Yes for fruit, vegetables and other fresh goods.", also: ["perishable"] },
  { key: "seo_title", label: "Search title", on: "product", kind: "text", about: "The title for search engines.", also: ["seo title", "meta title"] },
  { key: "seo_description", label: "Search text", on: "product", kind: "text", about: "The text for search engines.", also: ["seo description", "meta description"] },
];
const BY_KEY = new Map(SHEET_COLUMNS.map((c) => [c.key, c]));

const plainHeading = (text: string) => text.toLowerCase().replace(/[^a-z0-9%]+/g, "");
const HEADINGS = new Map(SHEET_COLUMNS.flatMap((c) => [c.label, ...(c.also ?? [])].map((h) => [plainHeading(h), c.key] as const)));

// ------------------------------------------------------------- reading files
/** Text of a CSV file as rows of cells. Finds out by itself whether commas, semicolons or tabs are between them. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const head = text.slice(0, text.search(/[\r\n]/) < 0 ? undefined : text.search(/[\r\n]/)).replace(/"[^"]*"/g, "");
  const mark = [",", ";", "\t"].map((m) => ({ m, n: head.split(m).length })).sort((a, b) => b.n - a.n)[0]!.m;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === mark) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…", deg: "°", frac12: "½", frac14: "¼", frac34: "¾", eacute: "é" };

/** The text of an HTML description, with headings, lists and bold text in our own spelling. */
export function fromHtml(html: string): string {
  if (!/<\/?[a-z][^>]*>/i.test(html)) return html;
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<h[1-6][^>]*>/gi, "\n\n## ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/?(p|div|h[1-6]|ul|ol|table|tr|section)[^>]*>/gi, "\n\n")
    .replace(/<(strong|b)(\s[^>]*)?>\s*([\s\S]*?)\s*<\/\1>/gi, (_, _tag, _attr, inner: string) => (inner.trim() ? `**${inner}**` : ""))
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, code: string) => {
      if (!code.startsWith("#")) return ENTITIES[code.toLowerCase()] ?? all;
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    })
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// -------------------------------------------------------------- single cells
const YES = ["yes", "y", "true", "1", "on", "continue", "shopify"];
const NO = ["no", "n", "false", "0", "off", "deny", "none"];
const STATUS: Record<string, ProductStatus> = { active: "published", published: "published", live: "published", true: "published", yes: "published", draft: "draft", hidden: "draft", unlisted: "draft", false: "draft", no: "draft", archived: "archived", archive: "archived" };

type Value = string | number | boolean | string[] | { amount: number; unit: Unit };
type Read = { value: Value } | { problem: string };

const plainNumber = (text: string) => text.replace(/(₹|rs\.?|inr)/gi, "").replace(/[,\s]/g, "").replace(/\/-$/, "");

/** What a cell says, or what is wrong with it. */
export function readCell(key: string, raw: string): Read {
  const text = raw.trim();
  const low = text.toLowerCase();
  switch (BY_KEY.get(key)?.kind) {
    case "money": {
      const plain = plainNumber(text);
      // Calculated prices like 156.45000000000002 are rounded.
      const amount = /^\d+\.\d{3,}$/.test(plain) ? Number(plain).toFixed(2) : plain;
      return rupeesToPaise(amount) === null ? { problem: `“${text}” is not an amount` } : { value: amount };
    }
    case "count":
    case "stock": {
      const n = Number(plainNumber(text));
      if (!Number.isInteger(n) || Math.abs(n) > 1_000_000) return { problem: `“${text}” is not a whole number` };
      return n < 0 && key === "low" ? { problem: "This can't be below zero" } : { value: n };
    }
    case "yes":
      return YES.includes(low) ? { value: true } : NO.includes(low) ? { value: false } : { problem: `Write yes or no instead of “${text}”` };
    case "status":
      return STATUS[low] ? { value: STATUS[low] } : { problem: `“${text}” should be active, draft or archived` };
    case "list":
      return { value: text.split(/[,;]/).map((t) => t.trim()).filter(Boolean) };
    case "weight": {
      const grams = /^[\d.,\s]+$/.test(text) ? Number(plainNumber(text)) : ((c) => (c?.unit === "g" ? c.amount : NaN))(readContent(text));
      return Number.isFinite(grams) && grams >= 0 && grams <= 100_000 ? { value: Math.round(grams) } : { problem: `“${text}” is not a weight in grams` };
    }
    case "content": {
      const content = readContent(text);
      return content ? { value: content } : { problem: `“${text}” should be like “500 g”, “1 litre” or “6 pieces”` };
    }
    case "gst": {
      const n = Number(text.replace(/[%\s]/g, ""));
      // Excel keeps 5% as 0.05.
      const rate = String(n > 0 && n < 1 ? Math.round(n * 10_000) / 100 : n);
      return GST_RATES.some((r) => r.value === rate) ? { value: rate } : { problem: `“${text}” is not a GST rate` };
    }
    case "hsn": {
      const digits = text.replace(/\s/g, "");
      // Spreadsheets drop the zero in front: 910 is 0910.
      const code = /^\d{3}(\d{2}(\d{2})?)?$/.test(digits) ? `0${digits}` : digits;
      return HSN.test(code) ? { value: code } : { problem: `“${text}” is not an HSN code: 4, 6 or 8 digits` };
    }
    case "mark":
      return /^non[\s-]*veg/.test(low) ? { value: "non_veg" } : /^(veg|yes|green)/.test(low) ? { value: "veg" } : { problem: `Write veg or non-veg instead of “${text}”` };
    case "barcode":
      return /^\d+[.,]\d+e\+?\d+$/i.test(text) ? { problem: "Your spreadsheet has shortened this number. Set the column to “Text” and enter it again" } : { value: text };
    case "pictures": {
      const all = text.split(/[\s,|]+/).filter(Boolean);
      const odd = all.find((u) => !/^https:\/\/[^/]+\/.+/i.test(u) && !/^\/(?!\/)/.test(u));
      return odd ? { problem: `The picture address “${odd.slice(0, 60)}” should start with https://` } : { value: all };
    }
    case "html":
      return { value: fromHtml(text) };
    default:
      return { value: text };
  }
}

// ------------------------------------------------------------- whole sheets
export type SheetCells = Record<string, string>;
export type SheetPack = { line: number; cells: SheetCells };
export type SheetProduct = { line: number; slug: string; title: string; cells: SheetCells; packs: SheetPack[] };
export type SheetProblem = { line: number; column: string; message: string };
export type Sheet = {
  products: SheetProduct[];
  problems: SheetProblem[];
  /** Headings that mean something here, in the order of the file. */
  used: string[];
  unknown: string[];
  /** The file has no names and addresses: packs are found by their SKU. */
  bySku: boolean;
};

const PACK_KEYS = new Set(SHEET_COLUMNS.filter((c) => c.on === "pack").map((c) => c.key));
export const columnLabel = (key: string) => BY_KEY.get(key)?.label ?? key;
/** Our own protection against formulas (an apostrophe in front) comes off again. */
const cleanCell = (text: string) => text.replace(/^'(?=[=+\-@])/, "").trim();

/**
 * Sorts the rows of a file into products and their packs, and lists what can't be read.
 * `sites` are the addresses of this shop: its own pictures are kept and not copied again.
 */
export function readSheet(table: string[][], sites: string[] = []): Sheet | { error: string } {
  const start = table.findIndex((r) => r.some((c) => c.trim()));
  if (start < 0) return { error: "This file is empty." };
  const heads = table[start]!.map((h) => HEADINGS.get(plainHeading(h)) ?? null);
  // Of two columns that mean the same ("Published" and "Status"), the one with our own heading counts.
  const at = new Map<string, number>();
  for (const [i, key] of heads.entries()) if (key && (!at.has(key) || plainHeading(table[start]![i]!) === plainHeading(columnLabel(key)))) at.set(key, i);
  const unknown = table[start]!.filter((h, i) => h.trim() && !heads[i]).map((h) => h.trim());
  const bySku = !at.has("title") && !at.has("slug");
  if (bySku && !at.has("sku")) return { error: "The first line should hold the headings, with at least “Name” or “SKU”. The example file shows how." };

  const ownPicture = (url: string) => {
    const site = sites.find((x) => url.startsWith(`${x.replace(/\/$/, "")}/`));
    return site ? url.slice(site.replace(/\/$/, "").length) : url;
  };
  const products: SheetProduct[] = [];
  const known = new Map<string, SheetProduct>();
  const problems: SheetProblem[] = [];
  let current: SheetProduct | null = null;
  for (const [i, row] of table.entries()) {
    if (i <= start) continue;
    const cells: SheetCells = {};
    for (const [key, n] of at) {
      const text = cleanCell(row[n] ?? "");
      if (text) cells[key] = key === "pictures" ? text.split(/[\s,|]+/).map(ownPicture).join(" ") : text;
    }
    if (!Object.keys(cells).length) continue;
    const line = i + 1;
    for (const [key, text] of Object.entries(cells)) {
      const read = readCell(key, text);
      if ("problem" in read) problems.push({ line, column: key, message: read.problem });
    }
    if (bySku) {
      if (!cells.sku) problems.push({ line, column: "sku", message: "Enter the SKU, so the pack can be found" });
      else products.push({ line, slug: "", title: "", cells: {}, packs: [{ line, cells }] });
      continue;
    }
    // Lines without a name belong to the product above.
    const id = cells.slug ? slugify(cells.slug) : cells.title ? slugify(cells.title) : "";
    if (id) {
      current = known.get(id) ?? null;
      if (!current) {
        current = { line, slug: id, title: cells.title ?? "", cells: {}, packs: [] };
        known.set(id, current);
        products.push(current);
      }
    } else if (cells.title || cells.slug) {
      problems.push({ line, column: "slug", message: cells.slug ? "Use letters from A to Z" : "Enter a web address with letters from A to Z, because the name has none" });
      current = null;
      continue;
    }
    if (!current) {
      problems.push({ line, column: "title", message: "Enter the name of the product" });
      continue;
    }
    const pack: SheetCells = {};
    for (const [key, text] of Object.entries(cells)) {
      if (PACK_KEYS.has(key)) pack[key] = text;
      else if (key === "pictures") current.cells.pictures = [current.cells.pictures, text].filter(Boolean).join(" ");
      else if (key !== "slug" && !current.cells[key]) current.cells[key] = text;
    }
    // Some exports have extra lines that only hold a further picture.
    if (Object.keys(pack).length) current.packs.push({ line, cells: pack });
  }
  if (!products.length && !problems.length) return { error: "There are no products below the headings." };
  return { products, problems, used: [...at.keys()], unknown, bySku };
}

/** Puts lines that were found by their SKU together under their products. */
export function groupBySku(products: SheetProduct[], owners: Record<string, { slug: string; title: string }>): { products: SheetProduct[]; problems: SheetProblem[] } {
  const found = new Map<string, SheetProduct>();
  const problems: SheetProblem[] = [];
  for (const p of products) {
    const sku = p.packs[0]!.cells.sku!;
    const owner = owners[sku.toUpperCase()];
    if (!owner) {
      problems.push({ line: p.line, column: "sku", message: `No pack in the shop has the SKU ${sku}` });
      continue;
    }
    const product = found.get(owner.slug) ?? { line: p.line, slug: owner.slug, title: owner.title, cells: {}, packs: [] };
    product.packs.push(...p.packs);
    found.set(owner.slug, product);
  }
  return { products: [...found.values()], problems };
}

/** "Spices & Masalas > Whole Spices" as its one or two names. Null if there are more levels than the shop has. */
export function categoryPath(text: string): string[] | null {
  const names = text.split(/\s*[>›»]\s*/).map((n) => n.trim()).filter(Boolean);
  return names.length >= 1 && names.length <= 2 ? names : null;
}

const TEXTS = ["title", "vendor", "product_type", "short_description", "description_md", "origin_place", "country_of_origin", "ingredients", "allergens", "storage_instructions", "how_to_use", "fssai_license", "manufacturer_info", "seo_title", "seo_description", "hsn_code", "gst_rate"] as const;

export type ApplyOptions = {
  /** Status of new products that have none in the file. */
  status: ProductStatus;
  /** Also set the stock of packs that exist already. */
  stock: boolean;
  /** Opening stock may be entered. */
  opening: boolean;
  /** Id of the category in the file ("" = none), or undefined to leave it. */
  category?: string;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A product with the lines of the file written over it. Empty cells change nothing and packs that
 * aren't in the file stay. `fetch` lists pictures that have to be copied from other websites.
 */
export function applySheet(was: ProductDraft, isNew: boolean, item: SheetProduct, o: ApplyOptions): { draft: ProductDraft; problems: SheetProblem[]; fetch: string[] } {
  const problems: SheetProblem[] = [];
  const reader = (line: number, cells: SheetCells) => (key: string): Value | undefined => {
    if (cells[key] === undefined) return undefined;
    const read = readCell(key, cells[key]);
    if ("value" in read) return read.value;
    problems.push({ line, column: key, message: read.problem });
    return undefined;
  };
  const draft: ProductDraft = { ...was, slug: item.slug || was.slug, options: was.options.map((x) => ({ ...x, values: [...x.values] })), packs: was.packs.map((p) => ({ ...p })) };
  const get = reader(item.line, item.cells);

  for (const key of TEXTS) {
    const value = get(key);
    if (value !== undefined) draft[key] = String(value);
  }
  const status = get("status") as ProductStatus | undefined;
  draft.status = status ?? (isNew ? o.status : was.status);
  if (o.category !== undefined) draft.category_id = o.category;
  const mark = get("dietary_mark");
  if (mark) draft.dietary_mark = mark as ProductDraft["dietary_mark"];
  for (const key of ["tags", "dietary"] as const) draft[key] = (get(key) as string[] | undefined) ?? was[key];
  for (const key of ["is_featured", "is_perishable"] as const) draft[key] = (get(key) as boolean | undefined) ?? was[key];
  const shelf = get("shelf_life");
  if (shelf !== undefined && shelf !== was.shelf_life) {
    // The owner's own words: they may be shown.
    draft.shelf_life = String(shelf);
    draft.shelf_life_approved = true;
  }

  // ---- options
  const names = [1, 2, 3].map((n) => String(get(`option${n}_name`) ?? ""));
  const texts = item.packs.map((p) => [1, 2, 3].map((n) => (/^default title$/i.test(p.cells[`option${n}`] ?? "") ? "" : (p.cells[`option${n}`] ?? "").trim())));
  const used = Math.max(1, ...texts.map((t) => t.findLastIndex((x) => x) + 1));
  if (isNew) draft.options = Array.from({ length: used }, (_, i) => ({ key: `o${i}`, name: names[i] && !same(names[i], "Title") ? names[i] : i === 0 ? "Pack size" : `Option ${i + 1}`, values: [] }));
  else if (used > draft.options.length) {
    problems.push({ line: item.line, column: `option${used}`, message: "This product has fewer options in the shop. Add the option on its page first" });
    return { draft, problems, fetch: [] };
  } else for (const [i, x] of draft.options.entries()) if (names[i] && !same(names[i], "Title")) x.name = names[i];
  if (isNew) draft.packs = [];

  // ---- packs
  const touched = new Map<string, number>();
  for (const [i, line] of item.packs.entries()) {
    const read = reader(line.line, line.cells);
    const sku = line.cells.sku?.trim() ?? "";
    const content = read("content") as { amount: number; unit: Unit } | undefined;
    const weight = read("weight") as number | undefined;
    const given = texts[i]!.slice(0, draft.options.length);
    // A single pack without a name is called after what is in it.
    if (!given[0] && isNew) given[0] = line.cells.content?.trim() || (item.packs.length > 1 ? sku : "") || "1 pack";
    let pack = sku ? draft.packs.find((p) => p.sku && same(p.sku, sku)) : undefined;
    pack ??= given[0] ? draft.packs.find((p) => pickedTexts(draft.options, p.picks).every((t, n) => same(t, given[n] ?? ""))) : draft.packs.length === 1 ? draft.packs[0] : undefined;
    if (!pack && !given[0]) {
      problems.push({ line: line.line, column: sku ? "sku" : "option1", message: sku ? `This product has no pack with the SKU ${sku}. Enter the name of the pack to add it` : "Which pack is this? Enter its name or its SKU" });
      continue;
    }
    if (pack && touched.has(pack.key)) {
      problems.push({ line: line.line, column: "option1", message: `This pack is in line ${touched.get(pack.key)} already` });
      continue;
    }
    if (given[0]) {
      const picks = draft.options.map((x, n) => {
        const text = given[n] || (pack ? pickedTexts(draft.options, pack.picks)[n]! : "");
        if (!text) problems.push({ line: line.line, column: `option${n + 1}`, message: `Enter the ${x.name.toLowerCase()}` });
        let value = x.values.find((v) => same(v.text, text));
        if (!value) x.values.push((value = { key: freshKey(), text }));
        return value.key;
      });
      if (pack) pack.picks = picks;
      else {
        const fresh: PackDraft = emptyPack(freshKey(), picks);
        const inside = content ?? readContent(given.join(" "));
        draft.packs.push((pack = { ...fresh, amount: inside?.amount ?? null, unit: inside?.unit ?? "", weight: guessWeight(inside) }));
      }
    }
    if (!pack) continue;
    touched.set(pack.key, line.line);
    if (sku) pack.sku = sku;
    if (content) Object.assign(pack, content);
    if (weight !== undefined) pack.weight = weight;
    for (const key of ["price", "mrp", "cost", "barcode"] as const) {
      const value = read(key);
      if (value !== undefined) pack[key] = String(value);
    }
    // Other shop systems write 0 when there is no higher price.
    if (Number(pack.mrp) === 0) pack.mrp = "";
    const low = read("low");
    if (low !== undefined) pack.lowAt = low as number;
    for (const key of ["tracked", "backorder", "active"] as const) {
      const value = read(key);
      if (value !== undefined) pack[key] = value as boolean;
    }
    const stock = read("stock") as number | undefined;
    if (stock !== undefined && (pack.id ? o.stock : o.opening)) pack.stock = pack.id ? stock : Math.max(0, stock);
  }
  for (const x of draft.options) x.values = x.values.filter((v) => draft.packs.some((p) => p.picks.includes(v.key)));

  // ---- pictures
  const listed = (get("pictures") as string[] | undefined) ?? [];
  const here = listed.filter((u) => u.startsWith("/"));
  if (here.length) {
    draft.pictures = here.map((url): PictureDraft => was.pictures.find((p) => p.url === url) ?? { key: freshKey(), id: null, url, alt: "", kind: "photo", width: null, height: null, pack: "" });
  }
  const elsewhere = [...new Set(listed.filter((u) => !u.startsWith("/")))].slice(0, 10);
  // A product that has pictures keeps them, or every import would add the same ones again.
  return { draft, problems, fetch: was.pictures.length && !here.length ? [] : elsewhere };
}

// ------------------------------------------------------------- writing files
const UNIT: Record<Unit, string> = { g: "g", ml: "ml", pc: "pc" };
const yes = (on: boolean) => (on ? "yes" : "no");

/** The lines of one product, one for each pack. What belongs to the product is on its first line only. */
export function sheetLines(p: ProductDraft, category: string, site: string): string[][] {
  const product: Record<string, string> = {
    title: p.title,
    status: p.status === "published" ? "active" : p.status,
    category,
    tags: p.tags.join(", "),
    dietary: p.dietary.join(", "),
    dietary_mark: p.dietary_mark === "non_veg" ? "non-veg" : p.dietary_mark,
    is_featured: yes(p.is_featured),
    is_perishable: yes(p.is_perishable),
    shelf_life: p.shelf_life,
    pictures: p.pictures.map((i) => (i.url.startsWith("/") ? `${site.replace(/\/$/, "")}${i.url}` : i.url)).join(" "),
    ...Object.fromEntries(p.options.map((o, i) => [`option${i + 1}_name`, o.name])),
    ...Object.fromEntries(TEXTS.filter((k) => k !== "title").map((k) => [k, p[k]])),
  };
  return p.packs.map((v, i) => {
    const texts = pickedTexts(p.options, v.picks);
    const pack: Record<string, string> = {
      slug: p.slug,
      option1: texts[0] ?? "",
      option2: texts[1] ?? "",
      option3: texts[2] ?? "",
      sku: v.sku,
      barcode: v.barcode,
      price: v.price,
      mrp: v.mrp,
      cost: v.cost,
      stock: v.tracked ? String(v.stock ?? 0) : "",
      tracked: yes(v.tracked),
      backorder: yes(v.backorder),
      low: String(v.lowAt ?? 0),
      weight: v.weight ? String(v.weight) : "",
      content: v.amount && v.unit ? `${v.amount} ${UNIT[v.unit]}` : "",
      active: yes(v.active),
    };
    return SHEET_COLUMNS.map((c) => pack[c.key] ?? (i === 0 ? (product[c.key] ?? "") : ""));
  });
}
