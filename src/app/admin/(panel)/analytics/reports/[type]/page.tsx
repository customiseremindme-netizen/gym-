import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BarList, ChartCard, LineChart } from "@/components/admin/charts";
import { adButton } from "@/components/admin/ui/button";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Figures, Page, Stack } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { RangePicker } from "@/components/admin/ui/range-picker";
import { resolveRange, todayIST } from "@/lib/admin/date-range";
import { dayText, rangeText, showValue, type Unit, whenText } from "@/lib/admin/format";
import { pageOf, param, type SearchParams } from "@/lib/admin/params";
import { isReportType, loadReport, mayRead, reportInfo, reportSort, reportTotals, sortReport, type ReportCell, type ReportColumn } from "@/lib/admin/reports";
import { requireStaffPage } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ type: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { type } = await params;
  return { title: isReportType(type) ? reportInfo(type).label : "Report" };
}

const isFigure = (c: ReportColumn) => c.kind === "count" || c.kind === "money" || c.kind === "percent";
const unitOf = (c: ReportColumn): Unit => (c.kind === "money" ? "money" : c.kind === "percent" ? "percent" : "count");
/** Percentages with at most one digit after the point. */
const figure = (c: ReportColumn, value: number) => (c.kind === "percent" ? `${Math.round(value * 10) / 10}%` : showValue(unitOf(c), value));

function show(c: ReportColumn, value: ReportCell) {
  if (value === null || value === "") return <span className="text-ad-sub">–</span>;
  if (c.kind === "day") return dayText(String(value));
  if (c.kind === "time") return whenText(String(value));
  return typeof value === "number" ? figure(c, value) : value;
}

export default async function ReportPage({ params, searchParams }: Props) {
  const { type } = await params;
  if (!isReportType(type)) notFound();
  const info = reportInfo(type);
  const { access } = await requireStaffPage(info.needs ?? "reports.view");
  if (!mayRead(type, access.permissions)) notFound();

  const query = await searchParams;
  const range = resolveRange({ range: param(query, "range"), from: param(query, "from"), to: param(query, "to") });
  const found = await loadReport((await getUserDb())!, type, range);
  const report = sortReport(found, param(query, "sort"));
  const { page, size, offset } = pageOf(query, 100);
  const { columns } = report;
  const totals = report.rows.length > 1 ? reportTotals(report) : [];
  const drawn = found.chart === undefined ? null : columns[found.chart]!;
  const [first, ...rest] = columns;
  const exportQuery = new URLSearchParams({ type, ...(range.key === "custom" ? { range: "custom", from: range.fromStr, to: range.toStr } : { range: range.key }), ...(param(query, "sort") ? { sort: param(query, "sort") } : {}) });
  const links = access.permissions.has(type === "tax" || type === "refunds" ? "orders.read" : "products.read");

  return (
    <Page
      title={info.label}
      back={{ href: "/admin/analytics/reports", label: "reports" }}
      subtitle={info.now ? info.hint : `${info.hint}. ${rangeText(range)}`}
      width="full"
      actions={
        <>
          {info.now ? null : <RangePicker range={range} today={todayIST()} />}
          {report.rows.length ? (
            <a href={`/api/admin/export/report?${exportQuery}`} download className={adButton()}>
              Export
            </a>
          ) : null}
        </>
      }
    >
      {report.rows.length === 0 ? (
        <Card flush>
          <EmptyState title="Nothing in these days">Choose other days to see more.</EmptyState>
        </Card>
      ) : (
        <Stack>
          {totals.length ? <Figures title="Together" items={totals.map((t) => ({ label: t.label, value: t.value === null ? "Unknown" : figure(t, t.value) }))} /> : null}
          {drawn && first!.kind === "day" && found.rows.length > 1 ? (
            <ChartCard title={drawn.label} table={{ headers: [first!.label, drawn.label], rows: found.rows.map((r) => [String(r[0]), figure(drawn, Number(r[found.chart!]))]) }}>
              <LineChart label={drawn.label} unit={unitOf(drawn)} points={found.rows.map((r) => ({ label: String(r[0]), value: Number(r[found.chart!]) }))} open={range.toStr === todayIST()} />
            </ChartCard>
          ) : drawn && found.rows.length > 1 ? (
            <Card title={`${drawn.label}: the ${Math.min(8, found.rows.length)} largest`}>
              <BarList
                unit={unitOf(drawn)}
                rows={[...found.rows]
                  .sort((a, b) => Number(b[found.chart!]) - Number(a[found.chart!]))
                  .slice(0, 8)
                  .map((r) => ({ label: String(r[0]), hint: type === "products" ? String(r[1] ?? "") : undefined, value: Number(r[found.chart!]) }))}
              />
            </Card>
          ) : null}
          <Card flush>
            <IndexTable
              label={info.label}
              columns={columns.map((c, i) => ({ key: String(i), label: c.label, align: isFigure(c) ? ("right" as const) : undefined, sort: reportSort(c, i), className: cn(!isFigure(c) && c.kind !== "text" && "whitespace-nowrap") }))}
              rows={report.rows.slice(offset, offset + size).map((r, i) => ({
                id: String(offset + i),
                label: String(r[0]),
                href: links ? (report.hrefs?.[offset + i] ?? undefined) : undefined,
                cells: Object.fromEntries(columns.map((c, j) => [String(j), j === 0 ? <span className="font-semibold">{show(c, r[j] ?? null)}</span> : show(c, r[j] ?? null)])),
                small: (
                  <>
                    <span className="block font-semibold">{show(first!, r[0] ?? null)}</span>
                    <span className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5">
                      {rest.map((c, j) => (
                        <span key={c.label} className="min-w-0">
                          <span className="text-ad-sub">{c.label} </span>
                          <span className="break-words tabular-nums">{show(c, r[j + 1] ?? null)}</span>
                        </span>
                      ))}
                    </span>
                  </>
                ),
              }))}
            />
            <Pager path={`/admin/analytics/reports/${type}`} params={query} page={page} size={size} total={report.rows.length} />
          </Card>
        </Stack>
      )}
    </Page>
  );
}
