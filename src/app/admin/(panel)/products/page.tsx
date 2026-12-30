import type { Metadata } from "next";
import { Package } from "lucide-react";
import { deleteProductsAction, setProductStatusAction, tagProductsAction } from "@/app/admin/_actions/products";
import { Badge, ProductBadge } from "@/components/admin/ui/badge";
import { adButton, LinkButton } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable, type Bulk } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { Thumb } from "@/components/admin/ui/thumb";
import { hrefWith, param, type SearchParams } from "@/lib/admin/params";
import { loadProducts, MISSING_OPTIONS, PRODUCT_SORTS, productChoices, productCounts, STOCK_OPTIONS, type ProductRow } from "@/lib/admin/products";
import { requireStaffPage } from "@/lib/auth/session";
import { formatINR } from "@/lib/money";
import { cn, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Products" };

const COLUMNS = [
  { key: "product", label: "Product", sort: ["title", "title-za"] as [string, string] },
  { key: "status", label: "Status" },
  { key: "stock", label: "Stock", sort: ["stock-low", "stock-high"] as [string, string] },
  { key: "price", label: "Price", align: "right" as const, sort: ["price-low", "price-high"] as [string, string] },
  { key: "category", label: "Category", sort: ["category-az", "category-za"] as [string, string] },
  { key: "brand", label: "Brand", sort: ["brand-az", "brand-za"] as [string, string], className: "max-xl:hidden" },
];

function stockText(p: ProductRow): { text: string; tone?: string } {
  if (p.stock === null) return { text: "Not counted" };
  const packs = p.packs > 1 ? ` in ${p.packs} packs` : "";
  if (p.soldOut) return { text: p.soldOut === p.packs ? "Sold out" : `${p.stock}${packs}, ${p.soldOut} sold out`, tone: "text-ad-bad-ink" };
  return { text: `${p.stock} in stock${p.packs > 1 ? `, ${p.packs} packs` : ""}`, tone: p.low ? "text-ad-warn-ink" : undefined };
}

const priceText = (p: ProductRow) => (p.price === null ? "No price" : p.priceTo && p.priceTo !== p.price ? `${formatINR(p.price)} to ${formatINR(p.priceTo)}` : formatINR(p.price));

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("products.read");
  const params = await searchParams;
  const [{ rows, total, page, size }, counts, choices] = await Promise.all([loadProducts(params), productCounts(), productChoices()]);
  const canWrite = access.permissions.has("products.write");
  const view = param(params, "view");

  const bulk: Bulk[] = [
    ...(canWrite
      ? [
          { label: "Edit all", href: "/admin/products/bulk" },
          { label: "Set as active", run: setProductStatusAction.bind(null, "published") },
          { label: "Set as draft", run: setProductStatusAction.bind(null, "draft") },
          { label: "Archive", run: setProductStatusAction.bind(null, "archived") },
          { label: "Add a tag", run: tagProductsAction.bind(null, true), input: { title: "Add a tag", label: "Tag", button: "Add tag", options: choices.tags } },
          { label: "Remove a tag", run: tagProductsAction.bind(null, false), input: { title: "Remove a tag", label: "Tag", button: "Remove tag", options: choices.tags } },
        ]
      : []),
    { label: "Export", href: "/api/admin/export/products", newTab: true },
    ...(canWrite
      ? [
          {
            label: "Delete",
            run: deleteProductsAction,
            tone: "critical" as const,
            confirm: { title: "Delete {n}?", text: "They are deleted for good, with their packs and stock history. Orders keep what was bought. To only hide products, archive them instead.", button: "Delete", tone: "critical" as const },
          },
        ]
      : []),
  ];

  return (
    <Page
      title="Products"
      width="full"
      actions={
        <>
          {counts.any ? (
            <a href={hrefWith("/api/admin/export/products", params, { page: null })} download className={adButton()}>
              Export
            </a>
          ) : null}
          {canWrite ? (
            <>
              <LinkButton href="/admin/products/import">Import</LinkButton>
              <LinkButton href="/admin/products/new" variant="primary">
                Add product
              </LinkButton>
            </>
          ) : null}
        </>
      }
    >
      {counts.any === 0 ? (
        <Card>
          <EmptyState
            icon={Package}
            title="Add your first product"
            action={
              canWrite ? (
                <>
                  <LinkButton href="/admin/products/import">Import from a spreadsheet</LinkButton>
                  <LinkButton href="/admin/products/new" variant="primary">
                    Add product
                  </LinkButton>
                </>
              ) : undefined
            }
          >
            A name, a price and a picture are enough to start. You can add the rest later.
          </EmptyState>
        </Card>
      ) : (
        <Card flush>
          <IndexFilters
            tabs={[
              { label: "All", value: "" },
              { label: "Active", value: "active", count: counts.active },
              { label: "Draft", value: "draft", count: counts.draft },
              { label: "Archived", value: "archived", count: counts.archived },
            ]}
            search="Search by name, brand, SKU or barcode"
            filters={[
              { param: "category", label: "Category", options: choices.categories.map((c) => ({ value: c.id, label: c.parent ? `${c.parent} › ${c.name}` : c.name })) },
              { param: "collection", label: "Collection", options: choices.collections.filter((c) => c.kind === "manual").map((c) => ({ value: c.id, label: c.title })) },
              { param: "vendor", label: "Brand", options: choices.vendors.map((v) => ({ value: v, label: v })) },
              { param: "type", label: "Type", options: choices.types.map((v) => ({ value: v, label: v })) },
              { param: "tag", label: "Tag", options: choices.tags.map((v) => ({ value: v, label: v })) },
              { param: "stock", label: "Stock", options: STOCK_OPTIONS },
              { param: "missing", label: "Missing", options: MISSING_OPTIONS },
            ]}
            sorts={PRODUCT_SORTS}
            defaultSort="title"
          />
          {rows.length === 0 ? (
            <EmptyState title="No products found">{view === "draft" ? "Products you haven't finished yet show here." : view === "archived" ? "Products you archive show here." : "Try other words, or clear the filters."}</EmptyState>
          ) : (
            <IndexTable
              label="Products"
              columns={COLUMNS}
              bulk={bulk}
              rows={rows.map((p) => {
                const stock = stockText(p);
                return {
                  id: p.id,
                  label: p.title,
                  href: canWrite ? `/admin/products/${p.id}` : undefined,
                  cells: {
                    product: (
                      <span className="flex min-w-52 items-center gap-3">
                        <Thumb url={p.image} name={p.title} />
                        <span className="min-w-0">
                          <span className="block font-semibold">{p.title}</span>
                          {p.demo ? <span className="block text-xs text-ad-sub">Example</span> : null}
                        </span>
                      </span>
                    ),
                    status: <ProductBadge status={p.status} />,
                    stock: <span className={cn("whitespace-nowrap", stock.tone)}>{stock.text}</span>,
                    price: <span className="whitespace-nowrap">{priceText(p)}</span>,
                    category: p.category ? <span className="block max-w-56 truncate">{p.category}</span> : <Badge tone="wait">No category</Badge>,
                    brand: <span className="block max-w-40 truncate">{p.vendor}</span>,
                  },
                  small: (
                    <span className="flex items-center gap-3">
                      <Thumb url={p.image} name={p.title} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-semibold">{p.title}</span>
                          <span className="shrink-0 tabular-nums">{p.price === null ? "No price" : formatINR(p.price)}</span>
                        </span>
                        <span className={cn("block truncate", stock.tone ?? "text-ad-sub")}>{stock.text}</span>
                        {p.status !== "published" ? (
                          <span className="mt-1 block">
                            <ProductBadge status={p.status} />
                          </span>
                        ) : null}
                      </span>
                    </span>
                  ),
                };
              })}
            />
          )}
          <Pager path="/admin/products" params={params} page={page} size={size} total={total} />
        </Card>
      )}
      {counts.any ? <p className="mt-3 text-center text-ad-sub">{pluralize(counts.active, "product")} in the shop</p> : null}
    </Page>
  );
}
