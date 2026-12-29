import type { CatalogItem, Category } from "@/lib/data/catalog";
import { discountPercent } from "@/lib/money";

/**
 * Filters of a product list, kept in the address (?diet=vegan&price=0-100), so
 * a filtered list can be shared, bookmarked and opened again with Back.
 * Pure functions: no database needed.
 */
export type ListingState = {
  /** Category slugs. */
  in: string[];
  diet: string[];
  price: string[];
  from: string[];
  brand: string[];
  stock: boolean;
  offer: boolean;
  sort: string;
  page: number;
};

export const PAGE_SIZE = 24;

/** Prices in rupees: "from-to", an empty end means "and more". */
export const PRICE_BANDS = [
  { value: "0-100", label: "Under ₹100" },
  { value: "100-250", label: "₹100 to ₹250" },
  { value: "250-500", label: "₹250 to ₹500" },
  { value: "500-", label: "₹500 and more" },
] as const;

type Params = Record<string, string | string[] | undefined>;

const many = (v: string | string[] | undefined): string[] =>
  [...new Set((Array.isArray(v) ? v : v ? [v] : []).map((x) => x.trim().slice(0, 80)).filter(Boolean))].slice(0, 20);
const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

export function parseListing(params: Params, sorts: readonly { value: string }[], defaultSort: string): ListingState {
  const page = Number.parseInt(one(params.page), 10);
  const sort = one(params.sort);
  return {
    in: many(params.in),
    diet: many(params.diet),
    price: many(params.price).filter((p) => PRICE_BANDS.some((b) => b.value === p)),
    from: many(params.from),
    brand: many(params.brand),
    stock: one(params.stock) === "1",
    offer: one(params.offer) === "1",
    sort: sorts.some((s) => s.value === sort) ? sort : defaultSort,
    page: Number.isFinite(page) && page > 1 ? Math.min(page, 500) : 1,
  };
}

/** How many filters are switched on (sorting and page don't count). */
export function activeCount(s: ListingState): number {
  return s.in.length + s.diet.length + s.price.length + s.from.length + s.brand.length + Number(s.stock) + Number(s.offer);
}

const inStock = (p: CatalogItem) => p.variants.some((v) => v.available > 0);
const shownPack = (p: CatalogItem) => p.variants.find((v) => v.available > 0) ?? p.variants[0]!;
const isOnOffer = (p: CatalogItem) => p.variants.some((v) => discountPercent(v.mrpPaise, v.pricePaise) >= 5);

function inBand(paise: number, band: string): boolean {
  const [from, to] = band.split("-");
  const rupees = paise / 100;
  return rupees >= Number(from) && (!to || rupees < Number(to));
}

type Group = "in" | "diet" | "price" | "from" | "brand";

function matches(p: CatalogItem, s: ListingState, categories: Category[], skip?: Group): boolean {
  if (skip !== "in" && s.in.length && !s.in.some((slug) => categories.some((c) => c.slug === slug && p.categoryIds.includes(c.id)))) return false;
  if (skip !== "diet" && s.diet.length && !s.diet.every((d) => p.dietary.includes(d))) return false; // vegan AND gluten-free
  if (skip !== "price" && s.price.length && !s.price.some((b) => inBand(shownPack(p).pricePaise, b))) return false;
  if (skip !== "from" && s.from.length && !(p.origin && s.from.includes(p.origin))) return false;
  if (skip !== "brand" && s.brand.length && !(p.vendor && s.brand.includes(p.vendor))) return false;
  if (s.stock && !inStock(p)) return false;
  if (s.offer && !isOnOffer(p)) return false;
  return true;
}

export function filterItems(items: CatalogItem[], state: ListingState, categories: Category[]): CatalogItem[] {
  return items.filter((p) => matches(p, state, categories));
}

/** Sold-out products go to the end, whatever the order. */
export function soldOutLast(items: CatalogItem[]): CatalogItem[] {
  return [...items.filter(inStock), ...items.filter((p) => !inStock(p))];
}

export type Facet = { group: Group; title: string; options: { value: string; label: string; count: number }[] };

/**
 * The filters worth offering for these products. The number next to a choice
 * says how many products it leaves together with the other filters.
 */
export function facetsOf(items: CatalogItem[], state: ListingState, categories: Category[], scope: { parentId: string | null; title: string }): Facet[] {
  const count = (group: Group, test: (p: CatalogItem) => boolean) => items.filter((p) => matches(p, state, categories, group) && test(p)).length;
  const values = (pick: (p: CatalogItem) => string[]) => [...new Set(items.flatMap(pick))].sort((a, b) => a.localeCompare(b, "en"));

  const facets: Facet[] = [
    {
      group: "in",
      title: scope.title,
      options: categories
        .filter((c) => c.parentId === scope.parentId && items.some((p) => p.categoryIds.includes(c.id)))
        .map((c) => ({ value: c.slug, label: c.name, count: count("in", (p) => p.categoryIds.includes(c.id)) })),
    },
    {
      group: "price",
      title: "Price",
      options: PRICE_BANDS.filter((b) => items.some((p) => inBand(shownPack(p).pricePaise, b.value))).map((b) => ({ ...b, count: count("price", (p) => inBand(shownPack(p).pricePaise, b.value)) })),
    },
    {
      group: "diet",
      title: "Diet",
      options: values((p) => p.dietary).map((d) => ({ value: d, label: d, count: items.filter((p) => matches(p, { ...state, diet: [...new Set([...state.diet, d])] }, categories)).length })),
    },
    { group: "from", title: "Grown or made in", options: values((p) => (p.origin ? [p.origin] : [])).map((v) => ({ value: v, label: v, count: count("from", (p) => p.origin === v) })) },
    { group: "brand", title: "Brand", options: values((p) => (p.vendor ? [p.vendor] : [])).map((v) => ({ value: v, label: v, count: count("brand", (p) => p.vendor === v) })) },
  ];
  // One choice is no choice, unless it is already ticked and must be possible to untick.
  return facets.filter((f) => f.options.length > 1 || state[f.group].length > 0);
}

/** Writes the filters back into an address. `keep` holds other values that must stay, like the search words. */
export function listingHref(path: string, state: ListingState, defaultSort: string, keep: Record<string, string> = {}): string {
  const q = new URLSearchParams(keep);
  for (const group of ["in", "diet", "price", "from", "brand"] as const) for (const v of state[group]) q.append(group, v);
  if (state.stock) q.set("stock", "1");
  if (state.offer) q.set("offer", "1");
  if (state.sort !== defaultSort) q.set("sort", state.sort);
  if (state.page > 1) q.set("page", String(state.page));
  const text = q.toString();
  return text ? `${path}?${text}` : path;
}

/** What is switched on, as removable labels: each with the address of the list without it. */
export function activeFilters(path: string, state: ListingState, facets: Facet[], defaultSort: string, keep: Record<string, string> = {}): { label: string; href: string }[] {
  const without = (change: Partial<ListingState>) => listingHref(path, { ...state, ...change, page: 1 }, defaultSort, keep);
  const chips: { label: string; href: string }[] = [];
  for (const group of ["in", "price", "diet", "from", "brand"] as const) {
    for (const value of state[group]) {
      const label = facets.find((f) => f.group === group)?.options.find((o) => o.value === value)?.label ?? value;
      chips.push({ label, href: without({ [group]: state[group].filter((v) => v !== value) }) });
    }
  }
  if (state.offer) chips.push({ label: "On offer", href: without({ offer: false }) });
  if (state.stock) chips.push({ label: "In stock", href: without({ stock: false }) });
  return chips;
}
