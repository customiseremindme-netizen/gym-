import "server-only";
import { cache } from "react";
import { draftMode } from "next/headers";
import { getPublicDb, getServiceDb, getUserDb } from "@/lib/db/client";
import { getStaffAccess } from "@/lib/auth/session";
import { storefrontCache } from "@/lib/cache";
import { matchesRules, parseRules, type CollectionRule, type RuleSubject } from "@/lib/commerce/collections";
import { isTone, type ToneName } from "@/lib/design/tones";
import { discountPercent } from "@/lib/money";

/**
 * The storefront's view of the catalogue.
 *
 * - `getCatalog()`: a light list of every published product (cards, filters,
 *   search, collections). Cached in pieces, so it stays fast with thousands of
 *   products.
 * - `getProductBySlug()`: one product with everything its page shows.
 */

// ---------------------------------------------------------------- categories
export type Category = {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  localName: string | null;
  description: string | null;
  imageUrl: string | null;
  imageAlt: string | null;
  tone: ToneName;
  pattern: string;
  sortOrder: number;
  showInMenu: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
};

const loadCategories = storefrontCache(
  "categories",
  async (): Promise<Category[]> => {
    const db = getPublicDb();
    if (!db) return [];
    const { data, error } = await db
      .from("categories")
      .select("id, parent_id, slug, name, local_name, description, image_url, image_alt, tone, pattern, sort_order, show_in_menu, seo_title, seo_description")
      .eq("is_active", true)
      .order("sort_order")
      .order("name");
    if (error) throw error;
    return (data ?? []).map((c) => ({
      id: c.id,
      parentId: c.parent_id,
      slug: c.slug,
      name: c.name,
      localName: c.local_name,
      description: c.description,
      imageUrl: c.image_url,
      imageAlt: c.image_alt,
      tone: isTone(c.tone) ? c.tone : "leaf",
      pattern: c.pattern,
      sortOrder: c.sort_order,
      showInMenu: c.show_in_menu,
      seoTitle: c.seo_title,
      seoDescription: c.seo_description,
    }));
  },
  [],
);

/** Active categories. A sub-category whose parent is hidden is hidden too. */
export const getCategories = cache(async (): Promise<Category[]> => {
  const all = await loadCategories();
  const ids = new Set(all.map((c) => c.id));
  return all.filter((c) => !c.parentId || ids.has(c.parentId));
});

export type CategoryNode = Category & { children: Category[] };

/** Categories by id, wherever they are in the tree, in the order asked for. */
export const pickCategories = (tree: CategoryNode[], ids: string[]): CategoryNode[] => {
  const all = tree.flatMap((c) => [c, ...c.children]);
  return ids.map((id) => all.find((c) => c.id === id)).filter((c): c is CategoryNode => !!c);
};

export const getCategoryTree = cache(async (): Promise<CategoryNode[]> => {
  const all = await getCategories();
  return all.filter((c) => !c.parentId).map((c) => ({ ...c, children: all.filter((x) => x.parentId === c.id) }));
});

/** The category itself followed by its parent (for breadcrumbs and category discounts). */
export function categoryPath(categories: Category[], id: string | null): Category[] {
  const own = categories.find((c) => c.id === id);
  if (!own) return [];
  const parent = own.parentId ? categories.find((c) => c.id === own.parentId) : undefined;
  return parent ? [own, parent] : [own];
}

// ------------------------------------------------------------- light catalogue
export type CatalogImage = { url: string; alt: string; kind: "photo" | "cutout" };

export type CatalogVariant = {
  id: string;
  title: string;
  options: string[];
  pricePaise: number;
  mrpPaise: number;
  /** Packs that can be bought now (999 = not counted or can be back-ordered). */
  available: number;
  low: boolean;
  amount: number | null;
  unit: string | null;
};

export type CatalogItem = {
  id: string;
  slug: string;
  title: string;
  blurb: string | null;
  aka: string[];
  vendor: string | null;
  type: string | null;
  tags: string[];
  dietary: string[];
  origin: string | null;
  /** Own category first, then its parent. */
  categoryIds: string[];
  categoryName: string | null;
  tone: ToneName;
  pattern: string;
  image: CatalogImage | null;
  optionNames: string[];
  variants: CatalogVariant[];
  featured: boolean;
  perishable: boolean;
  sortOrder: number;
  createdAt: string;
  rating: { average: number; count: number } | null;
  /** Units sold in the last 90 days (for "best selling"). */
  sold: number;
  collectionIds: string[];
};

export const UNCOUNTED = 999;

type VariantRow = {
  id: string;
  title: string;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  price_paise: number;
  mrp_paise: number;
  stock: number;
  track_stock: boolean;
  allow_backorder: boolean;
  low_stock_threshold: number;
  content_amount: number | null;
  content_unit: string | null;
  is_active: boolean;
  sort_order: number;
};

/** How many packs can be sold right now. */
export function sellable(v: { stock: number; track_stock: boolean; allow_backorder: boolean }): number {
  return !v.track_stock || v.allow_backorder ? UNCOUNTED : Math.max(0, v.stock);
}

function lightVariant(v: VariantRow): CatalogVariant {
  const available = sellable(v);
  return {
    id: v.id,
    title: v.title,
    options: [v.option1, v.option2, v.option3].filter((o): o is string => !!o),
    pricePaise: v.price_paise,
    mrpPaise: v.mrp_paise,
    available,
    low: available > 0 && available !== UNCOUNTED && available <= v.low_stock_threshold,
    amount: v.content_amount,
    unit: v.content_unit,
  };
}

const strings = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string" && v.trim() !== "") : []);

const CHUNK = 250;

type LightRow = Omit<CatalogItem, "categoryIds" | "categoryName" | "tone" | "pattern" | "rating" | "sold" | "collectionIds"> & { categoryId: string | null };

const loadChunk = storefrontCache(
  "catalog-chunk",
  async (from: number): Promise<LightRow[]> => {
    const db = getPublicDb();
    if (!db) return [];
    const { data, error } = await db
      .from("products")
      .select(
        `id, slug, title, short_description, also_known_as, vendor, product_type, tags, dietary, origin_place, category_id, option_names,
         is_featured, is_perishable, sort_order, created_at,
         product_images ( url, alt, kind, sort_order, variant_id ),
         product_variants ( id, title, option1, option2, option3, price_paise, mrp_paise, stock, track_stock, allow_backorder, low_stock_threshold, content_amount, content_unit, is_active, sort_order )`,
      )
      .eq("status", "published")
      .order("sort_order")
      .order("id")
      .range(from, from + CHUNK - 1);
    if (error) throw error;
    return (data ?? []).map((p) => {
      const images = [...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
      const image = images.find((i) => !i.variant_id) ?? images[0];
      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        blurb: p.short_description,
        aka: strings(p.also_known_as),
        vendor: p.vendor,
        type: p.product_type,
        tags: strings(p.tags),
        dietary: strings(p.dietary),
        origin: p.origin_place,
        categoryId: p.category_id,
        image: image ? { url: image.url, alt: image.alt || p.title, kind: image.kind === "cutout" ? "cutout" : "photo" } : null,
        optionNames: strings(p.option_names),
        variants: [...((p.product_variants ?? []) as VariantRow[])]
          .filter((v) => v.is_active)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map(lightVariant),
        featured: p.is_featured,
        perishable: p.is_perishable,
        sortOrder: p.sort_order,
        createdAt: p.created_at,
      };
    });
  },
  [],
);

type Signals = { ratings: Record<string, { average: number; count: number }>; sold: Record<string, number> };

/** Star ratings and units sold, for sorting and for the stars on cards. */
const loadSignals = storefrontCache(
  "catalog-signals",
  async (): Promise<Signals> => {
    const db = getServiceDb();
    if (!db) return { ratings: {}, sold: {} };
    const { data, error } = await db.rpc("catalog_signals", {});
    if (error) throw error;
    return data as unknown as Signals;
  },
  { ratings: {}, sold: {} },
);

export type Collection = {
  id: string;
  slug: string;
  title: string;
  descriptionMd: string;
  imageUrl: string | null;
  imageAlt: string | null;
  tone: ToneName;
  kind: "manual" | "smart";
  matchMode: "all" | "any";
  rules: CollectionRule[];
  sortBy: string;
  productIds: string[];
  seoTitle: string | null;
  seoDescription: string | null;
};

const loadCollections = storefrontCache(
  "collections",
  async (): Promise<Collection[]> => {
    const db = getPublicDb();
    if (!db) return [];
    const { data, error } = await db
      .from("collections")
      .select("id, slug, title, description_md, image_url, image_alt, tone, kind, match_mode, rules, sort_by, seo_title, seo_description, collection_products ( product_id, position )")
      .eq("is_active", true)
      .order("sort_order")
      .order("title");
    if (error) throw error;
    return (data ?? []).map((c) => ({
      id: c.id,
      slug: c.slug,
      title: c.title,
      descriptionMd: c.description_md,
      imageUrl: c.image_url,
      imageAlt: c.image_alt,
      tone: isTone(c.tone) ? c.tone : "leaf",
      kind: c.kind === "smart" ? "smart" : "manual",
      matchMode: c.match_mode === "any" ? "any" : "all",
      rules: parseRules(c.rules),
      sortBy: c.sort_by,
      productIds: [...(c.collection_products ?? [])].sort((a, b) => a.position - b.position).map((x) => x.product_id),
      seoTitle: c.seo_title,
      seoDescription: c.seo_description,
    }));
  },
  [],
);

export const getCollections = cache(async (): Promise<Collection[]> => loadCollections());

/** Every published product, light. */
export const getCatalog = cache(async (): Promise<CatalogItem[]> => {
  const rows: LightRow[] = [];
  for (let from = 0; ; from += CHUNK) {
    const chunk = await loadChunk(from);
    rows.push(...chunk);
    if (chunk.length < CHUNK || from > 20_000) break;
  }
  const [categories, collections, signals] = await Promise.all([getCategories(), getCollections(), loadSignals()]);
  return rows
    .filter((r) => r.variants.length > 0)
    .map(({ categoryId, ...r }) => {
      const path = categoryPath(categories, categoryId);
      const own = path[0];
      const look = path.at(-1);
      const item: CatalogItem = {
        ...r,
        categoryIds: path.map((c) => c.id),
        categoryName: own?.name ?? null,
        tone: look?.tone ?? "leaf",
        pattern: look?.pattern ?? "rows",
        rating: signals.ratings[r.id] ?? null,
        sold: signals.sold[r.id] ?? 0,
        collectionIds: [],
      };
      const subject = ruleSubject(item);
      item.collectionIds = collections
        .filter((c) => (c.kind === "manual" ? c.productIds.includes(r.id) : matchesRules(subject, c.rules, c.matchMode)))
        .map((c) => c.id);
      return item;
    });
});

/** What the rules of a collection look at. */
export function ruleSubject(item: CatalogItem): RuleSubject {
  const best = bestVariant(item);
  return { ...item, pricePaise: best.pricePaise, discountPercent: discountPercent(best.mrpPaise, best.pricePaise), inStock: item.variants.some((v) => v.available > 0) };
}

/** The products a set of rules finds, for the preview in the admin. */
export async function getRuleMatches(rules: CollectionRule[], mode: "all" | "any", sort: string): Promise<CatalogItem[]> {
  const found = (await getCatalog()).filter((item) => matchesRules(ruleSubject(item), rules, mode));
  return sortItems(found, sort);
}

/** The pack shown first: the first one in stock, so a sold-out size doesn't hide one that can be bought. */
export function bestVariant(item: Pick<CatalogItem, "variants">): CatalogVariant {
  return item.variants.find((v) => v.available > 0) ?? item.variants[0]!;
}

export async function getCatalogItems(ids: string[]): Promise<CatalogItem[]> {
  const byId = new Map((await getCatalog()).map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is CatalogItem => !!p);
}

/** Products of a collection in the collection's own order. */
export async function getCollectionItems(collection: Collection): Promise<CatalogItem[]> {
  const items = (await getCatalog()).filter((p) => p.collectionIds.includes(collection.id));
  if (collection.sortBy === "manual") {
    if (collection.kind === "smart") return items;
    const position = new Map(collection.productIds.map((id, i) => [id, i]));
    return items.sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
  }
  return sortItems(items, collection.sortBy);
}

export const SORTS = [
  { value: "featured", label: "Recommended" },
  { value: "best_selling", label: "Best selling" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "discount", label: "Biggest saving" },
  { value: "title", label: "Name: A to Z" },
] as const;

export function sortItems(items: CatalogItem[], by: string): CatalogItem[] {
  const price = (p: CatalogItem) => bestVariant(p).pricePaise;
  const saving = (p: CatalogItem) => discountPercent(bestVariant(p).mrpPaise, bestVariant(p).pricePaise);
  const list = [...items];
  switch (by) {
    case "best_selling":
      return list.sort((a, b) => b.sold - a.sold || Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder);
    case "newest":
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.sortOrder - b.sortOrder);
    case "price_asc":
      return list.sort((a, b) => price(a) - price(b));
    case "price_desc":
      return list.sort((a, b) => price(b) - price(a));
    case "discount":
      return list.sort((a, b) => saving(b) - saving(a));
    case "title":
      return list.sort((a, b) => a.title.localeCompare(b.title, "en"));
    default:
      return list;
  }
}

// ------------------------------------------------------------ one full product
export type NutritionRow = { nutrient: string; per_100g: string; per_serving?: string; rda?: string };

export type ProductImage = {
  id: string;
  url: string;
  alt: string;
  kind: "photo" | "cutout";
  width: number | null;
  height: number | null;
  /** The variant this photo belongs to; null = shown for every variant. */
  variantId: string | null;
};

/** The photos to show for one variant: shared photos plus its own. */
export function imagesForVariant<T extends { variantId?: string | null }>(images: T[], variantId: string | null | undefined): T[] {
  const shown = images.filter((i) => !i.variantId || i.variantId === variantId);
  return shown.length ? shown : images;
}

export type Batch = { code: string; madeOn: string | null; bestBefore: string | null; origin: string | null; reportUrl: string | null };

export type ProductVariant = CatalogVariant & { sku: string; barcode: string | null; weightGrams: number; backorder: boolean; batch: Batch | null };

export type Product = {
  id: string;
  slug: string;
  title: string;
  shortTitle: string | null;
  blurb: string | null;
  descriptionMd: string;
  status: string;
  vendor: string | null;
  type: string | null;
  tags: string[];
  aka: string[];
  dietaryMark: string | null;
  dietary: string[];
  ingredients: string | null;
  allergens: string | null;
  nutrition: NutritionRow[];
  nutritionNote: string | null;
  claims: string[];
  certifications: { name: string; number: string }[];
  attributes: { label: string; value: string }[];
  storage: string | null;
  howToUse: string | null;
  shelfLife: string | null;
  originPlace: string | null;
  countryOfOrigin: string;
  manufacturerInfo: string | null;
  fssaiLicense: string | null;
  isPerishable: boolean;
  pairsWith: string[];
  optionNames: string[];
  images: ProductImage[];
  variants: ProductVariant[];
  /** Own category first, then its parent. */
  categories: Category[];
  tone: ToneName;
  pattern: string;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageUrl: string | null;
  updatedAt: string;
  createdAt: string;
};

const PRODUCT_SELECT = `
  id, slug, title, short_title, short_description, description_md, status, category_id, vendor, product_type, tags, option_names, also_known_as,
  ingredients, allergens, dietary_mark, dietary, nutrition, nutrition_note, claims, certifications, attributes, storage_instructions, how_to_use,
  shelf_life, shelf_life_approved, origin_place, country_of_origin, manufacturer_info, fssai_license, is_perishable, pairs_with,
  seo_title, seo_description, og_image_url, created_at, updated_at,
  product_images ( id, url, alt, kind, width, height, sort_order, variant_id ),
  product_variants ( id, title, option1, option2, option3, sku, barcode, weight_grams, price_paise, mrp_paise, stock, track_stock, allow_backorder,
    low_stock_threshold, content_amount, content_unit, is_active, sort_order )
`;

type FullRow = Record<string, unknown> & {
  product_images: { id: string; url: string; alt: string; kind: string; width: number | null; height: number | null; sort_order: number; variant_id: string | null }[] | null;
  product_variants: (VariantRow & { sku: string; barcode: string | null; weight_grams: number })[] | null;
};

const objects = (raw: unknown): Record<string, unknown>[] => (Array.isArray(raw) ? raw.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : []);
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function mapProduct(row: FullRow, batches: Record<string, Batch>, categories: Category[]): Product {
  const path = categoryPath(categories, (row.category_id as string | null) ?? null);
  const look = path.at(-1);
  return {
    id: row.id as string,
    slug: row.slug as string,
    title: row.title as string,
    shortTitle: txt(row.short_title),
    blurb: txt(row.short_description),
    descriptionMd: (row.description_md as string) ?? "",
    status: row.status as string,
    vendor: txt(row.vendor),
    type: txt(row.product_type),
    tags: strings(row.tags),
    aka: strings(row.also_known_as),
    dietaryMark: txt(row.dietary_mark),
    dietary: strings(row.dietary),
    ingredients: txt(row.ingredients),
    allergens: txt(row.allergens),
    nutrition: objects(row.nutrition)
      .filter((r) => typeof r.nutrient === "string")
      .map((r) => ({ nutrient: String(r.nutrient), per_100g: String(r.per_100g ?? ""), per_serving: String(r.per_serving ?? ""), rda: String(r.rda ?? "") })),
    nutritionNote: txt(row.nutrition_note),
    // Claims and certificates are regulated statements: only shown once the owner approves them.
    claims: objects(row.claims)
      .filter((c) => c.approved === true && txt(c.label))
      .map((c) => String(c.label).trim()),
    certifications: objects(row.certifications)
      .filter((c) => c.approved === true && txt(c.name))
      .map((c) => ({ name: String(c.name).trim(), number: String(c.number ?? "").trim() })),
    attributes: objects(row.attributes)
      .filter((a) => txt(a.label) && txt(a.value))
      .map((a) => ({ label: String(a.label).trim(), value: String(a.value).trim() })),
    storage: txt(row.storage_instructions),
    howToUse: txt(row.how_to_use),
    shelfLife: row.shelf_life_approved ? txt(row.shelf_life) : null,
    originPlace: txt(row.origin_place),
    countryOfOrigin: txt(row.country_of_origin) ?? "India",
    manufacturerInfo: txt(row.manufacturer_info),
    fssaiLicense: txt(row.fssai_license),
    isPerishable: Boolean(row.is_perishable),
    pairsWith: strings(row.pairs_with),
    optionNames: strings(row.option_names),
    images: [...(row.product_images ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((i) => ({ id: i.id, url: i.url, alt: i.alt || (row.title as string), kind: i.kind === "cutout" ? "cutout" : "photo", width: i.width, height: i.height, variantId: i.variant_id })),
    variants: [...(row.product_variants ?? [])]
      .filter((v) => v.is_active)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((v) => ({ ...lightVariant(v), sku: v.sku, barcode: v.barcode, weightGrams: v.weight_grams, backorder: v.track_stock && v.allow_backorder && v.stock <= 0, batch: batches[v.id] ?? null })),
    categories: path,
    tone: look?.tone ?? "leaf",
    pattern: look?.pattern ?? "rows",
    seoTitle: txt(row.seo_title),
    seoDescription: txt(row.seo_description),
    ogImageUrl: txt(row.og_image_url),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

const loadProduct = storefrontCache(
  "product",
  async (slug: string): Promise<{ row: FullRow; batches: Record<string, Batch> } | null> => {
    const db = getPublicDb();
    const service = getServiceDb();
    if (!db || !service) return null;
    const { data, error } = await db.from("products").select(PRODUCT_SELECT).eq("slug", slug).eq("status", "published").maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const { data: batches, error: batchError } = await service.rpc("current_batches", { p_product_id: data.id });
    if (batchError) throw batchError;
    return { row: data as unknown as FullRow, batches: (batches ?? {}) as unknown as Record<string, Batch> };
  },
  null,
);

export const getProductBySlug = cache(async (slug: string): Promise<Product | null> => {
  const [loaded, categories] = await Promise.all([loadProduct(slug), getCategories()]);
  return loaded ? mapProduct(loaded.row, loaded.batches, categories) : null;
});

/**
 * Lets signed-in staff preview a draft product on the real product page
 * (preview mode must be switched on from the dashboard). The access rules
 * still hide drafts from everyone else.
 */
export const getPreviewProductBySlug = cache(async (slug: string): Promise<Product | null> => {
  if (!(await draftMode()).isEnabled) return null;
  const access = await getStaffAccess();
  if (!access?.permissions.has("products.read")) return null;
  const db = await getUserDb();
  if (!db) return null;
  const { data, error } = await db.from("products").select(PRODUCT_SELECT).eq("slug", slug).maybeSingle();
  if (error || !data) return null;
  return mapProduct(data as unknown as FullRow, {}, await getCategories());
});

/** "Goes well with": the owner's picks first, then popular products from the same shelf. */
export async function getRelated(product: Product, limit = 8): Promise<{ pairs: CatalogItem[]; similar: CatalogItem[] }> {
  const catalog = await getCatalog();
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const pairs = product.pairsWith.map((id) => byId.get(id)).filter((p): p is CatalogItem => !!p && p.id !== product.id);
  const taken = new Set([product.id, ...pairs.map((p) => p.id)]);
  const own = product.categories[0]?.id;
  const top = product.categories.at(-1)?.id;
  const similar = catalog
    .filter((p) => !taken.has(p.id) && top && p.categoryIds.includes(top))
    .sort((a, b) => Number(b.categoryIds[0] === own) - Number(a.categoryIds[0] === own) || b.sold - a.sold || a.sortOrder - b.sortOrder)
    .slice(0, limit);
  return { pairs: pairs.slice(0, limit), similar };
}
