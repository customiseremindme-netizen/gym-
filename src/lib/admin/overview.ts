import "server-only";
import type { Point } from "@/components/admin/charts";
import type { Db } from "@/lib/db/client";
import type { report_summary } from "@/lib/db/rpc/reports";
import type { report_live, report_visits } from "@/lib/db/rpc/statistics";
import { daysIn, periodBefore, todayIST, type DateRange } from "./date-range";
import type { Unit } from "./format";

export type Summary = Awaited<ReturnType<typeof report_summary>>;
export type Visits = Awaited<ReturnType<typeof report_visits>>;
export type Live = Awaited<ReturnType<typeof report_live>>;

export type Metric = { key: string; label: string; unit: Unit; value: number; before: number; points: Point[]; hint: string };
export type Overview = { metrics: Metric[]; summary: Summary; summaryBefore: Summary; visits: Visits; visitsBefore: Visits };

type Moment = { label: string; orders: number; sales: number; sessions: number; ordered: number };

const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
const percent = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

/** Sales, orders and visits for a range, each beside the same number of days before it. */
export async function loadOverview(db: Db, range: DateRange): Promise<Overview> {
  const before = periodBefore(range);
  const args = (r: DateRange) => ({ p_from: r.from.toISOString(), p_to: r.to.toISOString() });
  const single = daysIn(range) === 1;
  const moments = async (r: DateRange, visits: Visits): Promise<Moment[]> => {
    if (single) {
      const { data } = await db.rpc("report_hours", { p_day: r.fromStr });
      return (data ?? []).map((h) => ({ label: hourName(h.hour), orders: h.orders, sales: h.revenue_paise - h.refunds_paise, sessions: h.sessions, ordered: h.ordered }));
    }
    const { data } = await db.rpc("report_daily_sales", args(r));
    const seen = new Map(visits.days.map((d) => [d.day, d]));
    return (data ?? []).map((d) => ({ label: d.day, orders: d.orders, sales: d.revenue_paise - d.refunds_paise, sessions: seen.get(d.day)?.sessions ?? 0, ordered: seen.get(d.day)?.ordered ?? 0 }));
  };
  const load = async (r: DateRange) => {
    const [summary, visits] = await Promise.all([db.rpc("report_summary", args(r)), db.rpc("report_visits", { p_from_day: r.fromStr, p_to_day: r.toStr })]);
    if (summary.error || visits.error) throw new Error(summary.error?.message ?? visits.error?.message);
    const v = visits.data as unknown as Visits;
    return { summary: summary.data as unknown as Summary, visits: v, moments: await moments(r, v) };
  };
  const [now, then] = await Promise.all([load(range), load(before)]);

  // Hours of today that haven't come yet stay empty instead of dropping to zero.
  const hourNow = single && range.fromStr === todayIST() ? new Date(Date.now() + 330 * 60_000).getUTCHours() : 24;
  const points = (pick: (m: Moment) => number): Point[] =>
    now.moments.map((m, i) => ({ label: m.label, value: single && i > hourNow ? null : pick(m), before: then.moments[i] ? pick(then.moments[i]!) : null }));
  const average = (s: Summary) => (s.orders ? s.gross_sales_paise / s.orders : 0);

  const metrics: Metric[] = [
    { key: "sales", label: "Sales", unit: "money", value: now.summary.net_sales_paise, before: then.summary.net_sales_paise, points: points((m) => m.sales), hint: "Orders placed, cash on delivery included, less refunds" },
    { key: "orders", label: "Orders", unit: "count", value: now.summary.orders, before: then.summary.orders, points: points((m) => m.orders), hint: "Orders placed, without cancelled ones" },
    { key: "visits", label: "Visits", unit: "count", value: now.visits.sessions, before: then.visits.sessions, points: points((m) => m.sessions), hint: "One visitor on one day counts once" },
    { key: "conversion", label: "Visits that ordered", unit: "percent", value: percent(now.visits.ordered, now.visits.sessions), before: percent(then.visits.ordered, then.visits.sessions), points: points((m) => percent(m.ordered, m.sessions)), hint: "Share of visits that ended with an order" },
    { key: "average", label: "Average order", unit: "money", value: average(now.summary), before: average(then.summary), points: points((m) => (m.orders ? m.sales / m.orders : 0)), hint: "Sales divided by orders" },
  ];
  return { metrics, summary: now.summary, summaryBefore: then.summary, visits: now.visits, visitsBefore: then.visits };
}
