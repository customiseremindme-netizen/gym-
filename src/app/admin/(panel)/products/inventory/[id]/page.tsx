import type { Metadata } from "next";
import { FileText } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddBatchButton, EditBatchButton } from "@/components/admin/products/batch-button";
import { StockButton } from "@/components/admin/products/stock-button";
import { Badge, ProductBadge } from "@/components/admin/ui/badge";
import { LinkButton, TextLink } from "@/components/admin/ui/button";
import { Card, CardBand, Columns, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { Thumb } from "@/components/admin/ui/thumb";
import { dayText, whenInText, whenText } from "@/lib/admin/format";
import type { SearchParams } from "@/lib/admin/params";
import { loadPack } from "@/lib/admin/stock";
import { requireStaffPage } from "@/lib/auth/session";
import { todayIst } from "@/lib/db/rpc/helpers";
import { hasEmail } from "@/lib/orders/contact";
import { freshness, MOVEMENTS } from "@/lib/products/stock";
import { cn, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Stock history" };

const PATH = "/admin/products/inventory";
const UUID = /^[0-9a-f-]{36}$/;

export default async function PackPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("inventory.read");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const pack = UUID.test(id) ? await loadPack(id, query) : null;
  if (!pack) notFound();
  const can = access.permissions;
  const canWrite = can.has("inventory.write");
  const today = todayIst();
  const name = `${pack.product}, ${pack.pack}`;
  const known = { id: pack.id, name };

  return (
    <Page
      title={pack.product}
      back={{ href: PATH, label: "inventory" }}
      badges={
        <>
          {pack.status !== "published" ? <ProductBadge status={pack.status} /> : null}
          {pack.active ? null : <Badge>Pack is switched off</Badge>}
        </>
      }
      subtitle={`${pack.pack}, SKU ${pack.sku}`}
      actions={
        <>
          {can.has("products.write") ? <LinkButton href={`/admin/products/${pack.productId}`}>Open product</LinkButton> : null}
          {canWrite && pack.tracked ? <StockButton pack={{ ...known, available: pack.available, inOrders: pack.inOrders }} /> : null}
        </>
      }
    >
      <Columns
        asideFirst
        aside={
          <>
            <Card>
              <div className="flex items-center gap-3">
                <Thumb url={pack.image} name={pack.product} size="lg" />
                <div className="min-w-0">
                  {pack.tracked ? (
                    <>
                      <p className={cn("text-2xl/8 font-bold tabular-nums", pack.available <= 0 ? "text-ad-bad-ink" : pack.low && "text-ad-warn-ink")}>{pack.available}</p>
                      <p className="text-ad-sub">can be sold{pack.low ? ", running low" : pack.available <= 0 ? (pack.backorder ? ", still open for orders" : ", sold out") : ""}</p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold">Not counted</p>
                      <p className="text-ad-sub">Can always be ordered.</p>
                    </>
                  )}
                </div>
              </div>
              {pack.tracked ? (
                <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-ad-line pt-3">
                  <dt>In orders, not sent yet</dt>
                  <dd className="text-right tabular-nums">{pack.inOrders}</dd>
                  <dt>On the shelf</dt>
                  <dd className="text-right tabular-nums">{Math.max(0, pack.available + pack.inOrders)}</dd>
                  <dt className="text-ad-sub">Warn me at</dt>
                  <dd className="text-right text-ad-sub tabular-nums">{pack.lowAt}</dd>
                </dl>
              ) : null}
              {pack.siblings.length > 1 ? (
                <CardBand className="mt-3.5">
                  <p className="mb-1.5 text-ad-sub">Other packs</p>
                  <div className="flex flex-wrap gap-1.5">
                    {pack.siblings
                      .filter((s) => s.id !== pack.id)
                      .map((s) => (
                        <Link key={s.id} href={`${PATH}/${s.id}`} className="rounded-lg border border-ad-line px-2 py-1 hover:border-[#616161]">
                          {s.title}
                        </Link>
                      ))}
                  </div>
                </CardBand>
              ) : null}
            </Card>
            {pack.orders.length ? (
              <Card title="In these orders">
                <ul className="grid gap-1.5">
                  {pack.orders.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2">
                        {can.has("orders.read") ? <TextLink href={`/admin/orders/${o.id}`}>{o.number}</TextLink> : o.number}
                        {o.unpaid ? <span className="text-ad-sub">not paid yet</span> : null}
                      </span>
                      <span className="tabular-nums">{o.packs}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
            {pack.people.length ? (
              <Card title={`${pluralize(pack.waiting, "customer")} waiting`} hint="They get one email when it can be bought again.">
                {can.has("customers.read") ? (
                  <ul className="grid gap-1.5">
                    {pack.people.map((p) => (
                      <li key={p.id} className="min-w-0">
                        <span className="block truncate">{hasEmail(p.email) ? p.email : "No email"}</span>
                        <span className="block text-xs text-ad-sub">asked {whenInText(p.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Card>
            ) : null}
          </>
        }
      >
        <Card
          title="Batches"
          hint={pack.batches.length ? undefined : "Note the batch number, dates and lab report of each delivery. Customers see the newest one on the product page."}
          flush={pack.batches.length > 0}
          actions={canWrite ? <AddBatchButton pack={known} taken={pack.batches.map((b) => b.draft.batch_code)} today={today} /> : undefined}
        >
          {pack.batches.length ? (
            <ul className="border-t border-ad-line">
              {pack.batches.map((b) => {
                const state = freshness(b.draft.best_before || null, today);
                return (
                  <li key={b.id} className="flex items-start gap-3 border-b border-ad-line px-4 py-2.5 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold">{b.draft.batch_code}</span>
                        {b.current ? <Badge tone="good">Shown in the shop</Badge> : null}
                        {state && state.tone !== "plain" ? <Badge tone={state.tone}>{state.text}</Badge> : null}
                      </p>
                      <p className="text-ad-sub">
                        {[`${pluralize(b.received, "pack")} came in ${whenInText(b.receivedAt)}`, b.draft.made_on ? `packed ${dayText(b.draft.made_on)}` : "", b.draft.best_before ? `best before ${dayText(b.draft.best_before)}` : ""].filter(Boolean).join(", ")}
                      </p>
                      {b.draft.origin ? <p className="text-ad-sub">From {b.draft.origin}</p> : null}
                      {b.draft.note ? <p className="text-ad-sub">{b.draft.note}</p> : null}
                    </div>
                    {b.draft.report_url ? (
                      <a href={b.draft.report_url} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center gap-1 text-ad-link hover:underline md:min-h-7">
                        <FileText aria-hidden className="size-4" />
                        Report
                      </a>
                    ) : null}
                    {canWrite ? <EditBatchButton id={b.id} pack={known} draft={b.draft} today={today} /> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </Card>

        <Card title="History" flush>
          {pack.movements.length === 0 ? (
            <EmptyState title="No changes yet">Every sale, delivery and correction shows here.</EmptyState>
          ) : (
            <table className="w-full border-t border-ad-line text-left">
              <thead className="border-b border-ad-line bg-ad-hover text-xs text-ad-sub">
                <tr>
                  <th className="py-2 pl-4 pr-2 font-[550]">What happened</th>
                  <th className="px-2 py-2 font-[550] max-sm:hidden">When</th>
                  <th className="px-2 py-2 text-right font-[550]">Change</th>
                  <th className="py-2 pl-2 pr-4 text-right font-[550]">Left</th>
                </tr>
              </thead>
              <tbody>
                {pack.movements.map((m) => (
                  <tr key={m.id} className="border-b border-ad-line align-top last:border-0">
                    <td className="py-2 pl-4 pr-2">
                      {MOVEMENTS[m.reason] ?? m.reason}
                      {m.order ? <> in {can.has("orders.read") ? <TextLink href={`/admin/orders/${m.order.id}`}>{m.order.number}</TextLink> : m.order.number}</> : null}
                      {m.note && !m.order ? <span className="block text-ad-sub">{m.note}</span> : null}
                      {m.by ? <span className="block text-xs text-ad-sub">by {m.by}</span> : null}
                      <span className="block text-xs text-ad-sub sm:hidden">{whenText(m.at)}</span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 max-sm:hidden">{whenText(m.at)}</td>
                    <td className={cn("px-2 py-2 text-right font-semibold tabular-nums", m.delta > 0 && "text-ad-good-ink")}>{m.delta > 0 ? `+${m.delta}` : `−${Math.abs(m.delta)}`}</td>
                    <td className="py-2 pl-2 pr-4 text-right tabular-nums">{m.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Pager path={`${PATH}/${pack.id}`} params={query} page={pack.page} size={pack.size} total={pack.movementCount} />
        </Card>
      </Columns>
    </Page>
  );
}
