import type { Metadata } from "next";
import { Boxes, FileText, PackageOpen } from "lucide-react";
import { sendWaitingAction } from "@/app/admin/_actions/stock";
import { AddBatchButton, EditBatchButton } from "@/components/admin/products/batch-button";
import { StockNumber } from "@/components/admin/products/stock-button";
import { ActionButton } from "@/components/admin/ui/action-button";
import { Badge, ProductBadge } from "@/components/admin/ui/badge";
import { adButton } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable, type Bulk } from "@/components/admin/ui/index-table";
import { Banner, Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { Thumb } from "@/components/admin/ui/thumb";
import { dayText, whenText } from "@/lib/admin/format";
import { hrefWith, param, type SearchParams } from "@/lib/admin/params";
import { productChoices } from "@/lib/admin/products";
import { BATCH_SORTS, loadBatches, loadStock, STOCK_SORTS, stockCounts, type BatchRow, type StockRow } from "@/lib/admin/stock";
import { requireStaffPage } from "@/lib/auth/session";
import { todayIst } from "@/lib/db/rpc/helpers";
import { getEmailEnv } from "@/lib/env";
import { freshness } from "@/lib/products/stock";
import { cn, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Inventory" };

const PATH = "/admin/products/inventory";
const nameOf = (r: { product: string; pack: string }) => `${r.product}, ${r.pack}`;
const toneOf = (r: StockRow) => (!r.tracked ? undefined : r.available <= 0 ? "text-ad-bad-ink" : r.low ? "text-ad-warn-ink" : undefined);

export default async function InventoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("inventory.read");
  const params = await searchParams;
  const canWrite = access.permissions.has("inventory.write");
  const view = param(params, "view");
  const [counts, choices] = await Promise.all([stockCounts(), productChoices()]);
  const today = todayIst();

  return (
    <Page
      title="Inventory"
      subtitle={counts.units ? `${counts.units.toLocaleString("en-IN")} packs can be sold` : undefined}
      width="full"
      actions={
        <>
          {counts.any ? (
            <a href={hrefWith("/api/admin/export/inventory", params, { page: null })} download className={adButton()}>
              Export
            </a>
          ) : null}
          {canWrite && counts.any ? (
            <AddBatchButton variant="primary" today={today}>
              Add delivery
            </AddBatchButton>
          ) : null}
        </>
      }
    >
      {counts.any === 0 ? (
        <Card>
          <EmptyState icon={Boxes} title="Nothing to count yet">
            Once you have products, you see here how many packs of each are left.
          </EmptyState>
        </Card>
      ) : (
        <Card flush>
          <IndexFilters
            key={view === "batches" ? "batches" : "packs"}
            tabs={[
              { label: "All", value: "" },
              { label: "Running low", value: "low", count: counts.low },
              { label: "Sold out", value: "out", count: counts.out },
              { label: "Customers waiting", value: "waiting", count: counts.waiting },
              { label: "Batches", value: "batches", count: counts.soon },
            ]}
            search={view === "batches" ? "Search by batch number, product, SKU or place" : "Search by product, SKU or barcode"}
            filters={
              view === "batches"
                ? [
                    {
                      param: "due",
                      label: "Best before",
                      options: [
                        { value: "30", label: "Within 30 days" },
                        { value: "90", label: "Within 90 days" },
                        { value: "past", label: "Past its date" },
                      ],
                    },
                    { param: "report", label: "Lab report", options: [{ value: "no", label: "Missing" }] },
                  ]
                : [
                    { param: "category", label: "Category", options: choices.categories.map((c) => ({ value: c.id, label: c.parent ? `${c.parent} › ${c.name}` : c.name })) },
                    { param: "vendor", label: "Brand", options: choices.vendors.map((v) => ({ value: v, label: v })) },
                  ]
            }
            sorts={view === "batches" ? BATCH_SORTS : STOCK_SORTS}
            defaultSort={view === "batches" ? "new" : view === "low" || view === "out" ? "low" : "product"}
          />
          {view === "batches" ? <Batches params={params} canWrite={canWrite} today={today} any={counts.batches > 0} /> : <Packs params={params} canWrite={canWrite} canEditProducts={access.permissions.has("products.write")} view={view} />}
        </Card>
      )}
    </Page>
  );
}

const EMPTY: Record<string, [string, string]> = {
  low: ["Nothing is running low", "Packs show here once they reach the number you set in the product."],
  out: ["Nothing is sold out", "Every pack in the shop can be bought."],
  waiting: ["Nobody is waiting", "When something is sold out, customers can leave their email. They show here until it's back."],
};

async function Packs({ params, canWrite, canEditProducts, view }: { params: SearchParams; canWrite: boolean; canEditProducts: boolean; view: string }) {
  const { rows, total, page, size } = await loadStock(params);
  const [title, text] = param(params, "q") || param(params, "category") || param(params, "vendor") ? ["No packs found", "Try other words, or clear the filters."] : (EMPTY[view] ?? ["No packs found", "Try other words."]);
  const bulk: Bulk[] = canEditProducts && canWrite ? [{ label: "Count stock", href: "/admin/products/bulk?show=stock&by=pack" }] : [];
  const back = rows.some((r) => r.waiting && (r.available > 0 || !r.tracked || r.backorder) && r.status === "published");

  return (
    <>
      {view === "waiting" && back && canWrite ? (
        <Banner className="m-3 mb-0 md:mx-4" action={<ActionButton action={sendWaitingAction}>Send the emails now</ActionButton>}>
          {getEmailEnv() ? "Some of these are back in stock. Customers get an email within the hour." : "Some of these are back in stock, but the shop can't send emails yet."}
        </Banner>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState title={title}>{text}</EmptyState>
      ) : (
        <IndexTable
          label="Packs"
          bulk={bulk}
          columns={[
            { key: "product", label: "Product", sort: ["product", "product-za"] },
            { key: "sku", label: "SKU", sort: ["sku", "sku-za"], className: "max-lg:hidden" },
            { key: "waiting", label: "Waiting", align: "right", className: view === "waiting" ? undefined : "hidden" },
            { key: "shelf", label: "On the shelf", align: "right" },
            { key: "orders", label: "In orders", align: "right" },
            { key: "available", label: "Can be sold", align: "right", sort: ["low", "high"] },
          ]}
          rows={rows.map((r) => ({
            id: r.id,
            label: nameOf(r),
            href: `${PATH}/${r.id}`,
            cells: {
              product: (
                <span className="flex min-w-52 items-center gap-3">
                  <Thumb url={r.image} name={r.product} />
                  <span className="min-w-0">
                    <span className="block font-semibold">{r.product}</span>
                    <span className="block text-ad-sub">{r.pack}</span>
                  </span>
                  {r.status !== "published" ? <ProductBadge status={r.status} /> : null}
                </span>
              ),
              sku: <span className="whitespace-nowrap">{r.sku}</span>,
              waiting: r.waiting,
              shelf: r.tracked ? Math.max(0, r.available + r.inOrders) : <span className="text-ad-sub">Not counted</span>,
              orders: r.inOrders || <span className="text-ad-sub">0</span>,
              available: !r.tracked ? (
                <span className="text-ad-sub">Always</span>
              ) : canWrite ? (
                <StockNumber pack={{ id: r.id, name: nameOf(r), available: r.available }} tone={toneOf(r)} />
              ) : (
                <span className={toneOf(r)}>{r.available}</span>
              ),
            },
            small: (
              <span className="flex items-center gap-3">
                <Thumb url={r.image} name={r.product} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.product}</span>
                  <span className="block truncate text-ad-sub">
                    {r.pack}
                    {r.waiting ? `, ${r.waiting} waiting` : ""}
                  </span>
                </span>
                <span className={cn("shrink-0 text-right tabular-nums", toneOf(r))}>
                  <span className="block font-semibold">{r.tracked ? r.available : "Always"}</span>
                  {r.inOrders ? <span className="block text-xs text-ad-sub">{r.inOrders} in orders</span> : null}
                </span>
              </span>
            ),
          }))}
        />
      )}
      <Pager path={PATH} params={params} page={page} size={size} total={total} />
    </>
  );
}

const Dated = ({ row, today }: { row: BatchRow; today: string }) => {
  const state = freshness(row.draft.best_before || null, today);
  if (!state) return <span className="text-ad-sub">No date</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap">
      {dayText(row.draft.best_before)}
      {state.tone === "plain" ? null : <Badge tone={state.tone}>{state.text}</Badge>}
    </span>
  );
};

async function Batches({ params, canWrite, today, any }: { params: SearchParams; canWrite: boolean; today: string; any: boolean }) {
  const { rows, total, page, size } = await loadBatches(params);
  if (!any) {
    return (
      <EmptyState
        icon={PackageOpen}
        title="Note your deliveries"
        action={
          canWrite ? (
            <AddBatchButton variant="primary" today={today}>
              Add delivery
            </AddBatchButton>
          ) : undefined
        }
      >
        Keep the batch number, packing day, best-before date and lab report of each delivery. Customers see them on the product page.
      </EmptyState>
    );
  }
  return (
    <>
      {rows.length === 0 ? (
        <EmptyState title="No batches found">Try other words, or clear the filters.</EmptyState>
      ) : (
        <IndexTable
          label="Batches"
          columns={[
            { key: "batch", label: "Batch" },
            { key: "product", label: "Product" },
            { key: "received", label: "Came in" },
            { key: "date", label: "Best before" },
            { key: "origin", label: "From", className: "max-lg:hidden" },
            { key: "report", label: "Lab report" },
            { key: "edit", label: "", align: "right" },
          ]}
          rows={rows.map((b) => ({
            id: b.id,
            label: `batch ${b.draft.batch_code}`,
            href: `${PATH}/${b.packId}`,
            cells: {
              batch: <span className="font-semibold">{b.draft.batch_code}</span>,
              product: (
                <span className="flex min-w-48 items-center gap-3">
                  <Thumb url={b.image} name={b.product} size="sm" />
                  <span className="min-w-0">
                    {b.product}, {b.pack}
                  </span>
                </span>
              ),
              received: (
                <span className="whitespace-nowrap">
                  {pluralize(b.received, "pack")}
                  <span className="block text-ad-sub">{whenText(b.receivedAt)}</span>
                </span>
              ),
              date: <Dated row={b} today={today} />,
              origin: <span className="block max-w-56 truncate">{b.draft.origin}</span>,
              report: b.draft.report_url ? (
                <a href={b.draft.report_url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-ad-link hover:underline">
                  <FileText aria-hidden className="size-4" />
                  Open
                </a>
              ) : (
                <span className="text-ad-sub">None</span>
              ),
              edit: canWrite ? <EditBatchButton id={b.id} pack={{ id: b.packId, name: nameOf(b) }} draft={b.draft} today={today} /> : null,
            },
            small: (
              <>
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{b.draft.batch_code}</span>
                  <Dated row={b} today={today} />
                </span>
                <span className="mt-0.5 block truncate text-ad-sub">
                  {b.product}, {b.pack}
                </span>
                <span className="block text-ad-sub">{pluralize(b.received, "pack")} came in</span>
              </>
            ),
          }))}
        />
      )}
      <Pager path={PATH} params={params} page={page} size={size} total={total} />
    </>
  );
}
