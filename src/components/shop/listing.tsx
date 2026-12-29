import Link from "next/link";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { activeCount, activeFilters, facetsOf, filterItems, listingHref, PAGE_SIZE, parseListing, soldOutLast } from "@/lib/commerce/listing";
import { getCategories, SORTS, sortItems, type CatalogItem } from "@/lib/data/catalog";
import { getPublicSettings } from "@/lib/settings";
import { ProductGrid } from "@/components/product/product-grid";
import { LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { ListingFrame } from "./listing-frame";
import { Pages } from "./pages";

export type SearchParams = Record<string, string | string[] | undefined>;

/**
 * A list of products with filters, sorting and pages. The server picks the
 * products, so it is quick on a slow phone and readable for search engines.
 */
export async function Listing({
  items,
  params,
  path,
  keep = {},
  scope,
  ownOrder,
  empty,
}: {
  /** In the list's own order, before filters. */
  items: CatalogItem[];
  params: SearchParams;
  path: string;
  keep?: Record<string, string>;
  /** Which level of categories can be ticked. */
  scope: { parentId: string | null; title: string };
  /** What the list's own order is called ("Best match"). */
  ownOrder?: string;
  empty?: ReactNode;
}) {
  const [categories, settings] = await Promise.all([getCategories(), getPublicSettings()]);
  const sorts = ownOrder ? [{ value: "own", label: ownOrder }, ...SORTS.filter((s) => s.value !== "featured")] : SORTS;
  const defaultSort = sorts[0]!.value;
  const state = parseListing(params, sorts, defaultSort);
  if (items.length === 0) return <div className="wrap-site">{empty}</div>;

  const facets = facetsOf(items, state, categories, scope);
  const filtered = filterItems(items, state, categories);
  const sorted = soldOutLast(state.sort === "own" ? filtered : sortItems(filtered, state.sort));
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(state.page, pages);
  const shown = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const chips = activeFilters(path, state, facets, defaultSort, keep);
  const clearHref = listingHref(path, { ...state, in: [], diet: [], price: [], from: [], brand: [], stock: false, offer: false, page: 1 }, defaultSort, keep);

  return (
    <ListingFrame
      path={path}
      keep={keep}
      state={state}
      defaultSort={defaultSort}
      sorts={sorts}
      facets={facets}
      total={sorted.length}
      active={activeCount(state)}
      clearHref={clearHref}
      chips={
        chips.length ? (
          <ul aria-label="Filters in use" className="mb-6 flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <li key={c.href}>
                <Link href={c.href} replace scroll={false} className="chip flex h-9 items-center gap-1.5 bg-wash pl-3 pr-2 text-[0.95rem] font-medium text-ink hover:bg-line">
                  {c.label} <X aria-hidden className="size-4" />
                  <span className="sr-only">(remove)</span>
                </Link>
              </li>
            ))}
            {chips.length > 1 ? (
              <li>
                <Link href={clearHref} replace scroll={false} className="flex h-9 items-center px-2 font-semibold text-leaf underline-offset-4 hover:underline">
                  Clear all
                </Link>
              </li>
            ) : null}
          </ul>
        ) : null
      }
    >
      {shown.length ? (
        <>
          <ProductGrid items={shown} showUnitPrice={settings.product_page.show_unit_price} priority={4} headingLevel="h2" className="xl:grid-cols-4" />
          <Pages page={page} pages={pages} href={(n) => listingHref(path, { ...state, page: n }, defaultSort, keep)} />
        </>
      ) : (
        <Empty title="Nothing matches all of that" text="Take one filter away and look again.">
          <LinkButton href={clearHref} replace scroll={false} variant="outline">
            Clear all filters
          </LinkButton>
        </Empty>
      )}
    </ListingFrame>
  );
}
