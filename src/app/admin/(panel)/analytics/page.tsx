import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BarList, SplitBar } from "@/components/admin/charts";
import { Metrics } from "@/components/admin/home/metrics";
import { LinkButton, TextLink } from "@/components/admin/ui/button";
import { Card, Page } from "@/components/admin/ui/page";
import { RangePicker } from "@/components/admin/ui/range-picker";
import { daysIn, resolveRange, todayIST } from "@/lib/admin/date-range";
import { rangeText } from "@/lib/admin/format";
import { loadOverview, type Summary } from "@/lib/admin/overview";
import { param, type SearchParams } from "@/lib/admin/params";
import { loadReport, type Report, type ReportType } from "@/lib/admin/reports";
import { requireStaffPage } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { formatINR } from "@/lib/money";
import { cn, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Analytics" };

const DEVICES: Record<string, string> = { mobile: "Phones", desktop: "Computers", tablet: "Tablets" };

/** How the sales figure comes together, line by line. */
function SumUp({ s, canPrice }: { s: Summary; canPrice: boolean }) {
  const goods = s.goods_paise + s.discounts_paise;
  const taxOnTop = s.gross_sales_paise - s.goods_paise - s.shipping_collected_paise;
  const lines: [string, number, string?][] = [
    ["Goods", goods],
    ["Discounts", 0 - s.discounts_paise],
    ["Delivery and cash fees", s.shipping_collected_paise],
    ...(taxOnTop >= 100 ? ([["GST added on top", taxOnTop]] as [string, number][]) : []),
    ["Refunds", 0 - s.refunds_paise],
  ];
  return (
    <>
      <dl className="grid gap-2">
        {lines.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt>{label}</dt>
            <dd className="tabular-nums">{value < 0 ? `− ${formatINR(-value)}` : formatINR(value)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t border-ad-line pt-2 font-semibold">
          <dt>Sales</dt>
          <dd className="tabular-nums">{formatINR(s.net_sales_paise)}</dd>
        </div>
      </dl>
      <dl className="mt-4 grid gap-2 border-t border-ad-line pt-3">
        <div className="flex justify-between gap-3">
          <dt>Money received so far</dt>
          <dd className="tabular-nums">{formatINR(s.received_paise)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Profit on goods</dt>
          <dd className="tabular-nums">{s.profit_paise || !s.goods_without_cost_paise ? formatINR(s.profit_paise) : "Unknown"}</dd>
        </div>
      </dl>
      {s.goods_without_cost_paise > 0 ? (
        <p className="mt-1 text-ad-sub">
          Without goods for {formatINR(s.goods_without_cost_paise)} that have no cost price. {canPrice ? <TextLink href="/admin/products">Add them under Products</TextLink> : null}
        </p>
      ) : null}
    </>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("reports.view");
  const params = await searchParams;
  const range = resolveRange({ range: param(params, "range"), from: param(params, "from"), to: param(params, "to") });
  const db = (await getUserDb())!;
  const [{ metrics, summary, visits, open }, products, categories, payment, state, customers, discounts] = await Promise.all([
    loadOverview(db, range),
    ...(["products", "categories", "payment", "state", "customers", "discounts"] as const).map((type) => loadReport(db, type, range)),
  ]);
  const days = daysIn(range);
  const query = range.key === "custom" ? `range=custom&from=${range.fromStr}&to=${range.toStr}` : `range=${range.key}`;
  const more = (type: ReportType) => <TextLink href={`/admin/analytics/reports/${type}?${query}`}>Open report</TextLink>;

  // Packs of one product together.
  const best = new Map<string, { label: string; value: number; units: number; href?: string }>();
  products!.rows.forEach((r, i) => {
    const href = products!.hrefs?.[i] ?? undefined;
    const key = href ?? String(r[0]);
    const now = best.get(key) ?? { label: String(r[0]), value: 0, units: 0, href: access.permissions.has("products.read") ? href : undefined };
    best.set(key, { ...now, value: now.value + Number(r[5]), units: now.units + Number(r[3]) });
  });
  const top = [...best.values()].sort((a, b) => b.value - a.value).slice(0, 6);
  /** The first rows of a report as bars: names from the first column, figures from `at`. */
  const bars = (report: Report, at: number, hint?: (row: Report["rows"][number]) => string) => report.rows.slice(0, 6).map((r) => ({ label: String(r[0]), value: Number(r[at]), hint: hint?.(r) }));
  const total = (report: Report, at: number) => report.rows.reduce((sum, r) => sum + Number(r[at] ?? 0), 0);

  const cards: [string, ReactNode, ReactNode][] = [
    [
      "From visit to order",
      null,
      <BarList
        key="funnel"
        unit="count"
        share={visits.sessions}
        rows={
          visits.sessions
            ? [
                { label: "Visits", value: visits.sessions },
                { label: "Looked at a product", value: visits.viewed_product },
                { label: "Put something in the basket", value: visits.added_to_cart },
                { label: "Went to the checkout", value: visits.reached_checkout },
                { label: "Ordered", value: visits.ordered },
              ]
            : []
        }
      />,
    ],
    ["How sales add up", more("daily"), <SumUp key="sum" s={summary} canPrice={access.permissions.has("products.write")} />],
    ["Sales by category", more("categories"), <BarList key="categories" unit="money" rows={bars(categories!, 2)} share={total(categories!, 2)} />],
    ["Best sellers", more("products"), <BarList key="products" unit="money" rows={top.map((t) => ({ label: t.label, value: t.value, href: t.href, hint: pluralize(t.units, "pack") }))} />],
    [
      "Where visitors come from",
      more("sources"),
      <BarList key="sources" unit="count" rows={visits.sources.slice(0, 6).map((v) => ({ label: v.label, value: v.sessions, hint: v.ordered ? `${v.ordered} ordered` : undefined }))} share={visits.sessions} />,
    ],
    ["Sales by state", more("state"), <BarList key="state" unit="money" rows={bars(state!, 3, (r) => pluralize(Number(r[1]), "order"))} />],
    [
      "New and returning customers",
      more("customers"),
      <SplitBar
        key="customers"
        unit="money"
        parts={customers!.rows.map((r) => ({ label: String(r[0]).split(",")[0]!, value: Number(r[3]), hint: pluralize(Number(r[1]), "order") }))}
      />,
    ],
    ["Phones and computers", null, <SplitBar key="devices" unit="count" parts={visits.devices.map((d) => ({ label: DEVICES[d.label] ?? d.label, value: d.sessions, hint: d.ordered ? `${d.ordered} ordered` : undefined }))} />],
    ["How people pay", more("payment"), <BarList key="payment" unit="money" rows={bars(payment!, 3, (r) => pluralize(Number(r[1]), "order"))} share={total(payment!, 3)} />],
    [
      "Searches in the shop",
      more("searches"),
      visits.searches.length ? (
        <ul key="searches" className="grid gap-2">
          {visits.searches.slice(0, 7).map((s) => (
            <li key={s.label} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">{s.label}</span>
              <span className="shrink-0 tabular-nums">
                {s.results === 0 ? <span className="mr-2 text-ad-warn-ink">Nothing found</span> : null}
                <span className="font-medium">{s.searches}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p key="searches" className="py-6 text-center text-ad-sub">
          Nobody searched in this time
        </p>
      ),
    ],
    ["Pages viewed", more("pages"), <BarList key="pages" unit="count" rows={visits.pages.slice(0, 6).map((v) => ({ label: v.label === "/" ? "Homepage" : v.label, value: v.views }))} />],
    ["Discounts used", more("discounts"), <BarList key="discounts" unit="money" empty="No discount was used in this time" rows={bars(discounts!, 3, (r) => pluralize(Number(r[2]), "order"))} />],
  ];

  return (
    <Page
      title="Analytics"
      subtitle={`${rangeText(range)}, compared with ${range.key === "today" ? "yesterday up to this hour" : days === 1 ? "the day before" : `the ${days} days before`}`}
      width="full"
      actions={
        <>
          <RangePicker range={range} today={todayIST()} />
          <LinkButton href="/admin/analytics/live">Live view</LinkButton>
        </>
      }
    >
      <Metrics metrics={metrics} period={days === 1 ? rangeText(range) : range.key === "custom" ? "These days" : range.label} open={open} />
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {cards.map(([title, actions, body], i) => (
          <Card key={title} title={title} actions={actions} className={cn(i === cards.length - 1 && cards.length % 2 === 1 && "md:max-xl:col-span-2")}>
            {body}
          </Card>
        ))}
      </div>
    </Page>
  );
}
