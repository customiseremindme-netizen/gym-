/**
 * Date ranges for dashboard filters, in India Standard Time (UTC+5:30).
 * `from` is inclusive, `to` is exclusive.
 */
const IST_OFFSET_MIN = 330;
const DAY_MS = 86_400_000;

/** Midnight in India at the start of a day (YYYY-MM-DD). */
export function istMidnight(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MIN * 60 * 1000);
}

export function todayIST(): string {
  return new Date(Date.now() + IST_OFFSET_MIN * 60 * 1000).toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

const monthStart = (day: string) => `${day.slice(0, 7)}-01`;

/** First and last day of each ready-made range, counted from today. */
const PRESETS: Record<string, { label: string; days: (today: string) => [string, string] }> = {
  today: { label: "Today", days: (t) => [t, t] },
  yesterday: { label: "Yesterday", days: (t) => [addDays(t, -1), addDays(t, -1)] },
  "7d": { label: "Last 7 days", days: (t) => [addDays(t, -6), t] },
  "30d": { label: "Last 30 days", days: (t) => [addDays(t, -29), t] },
  "90d": { label: "Last 90 days", days: (t) => [addDays(t, -89), t] },
  month: { label: "This month", days: (t) => [monthStart(t), t] },
  last_month: {
    label: "Last month",
    days: (t) => {
      const end = addDays(monthStart(t), -1);
      return [monthStart(end), end];
    },
  },
  "365d": { label: "Last 12 months", days: (t) => [addDays(t, -364), t] },
};
export const RANGE_PRESETS = Object.entries(PRESETS).map(([key, p]) => ({ key, label: p.label }));

export type DateRange = { from: Date; to: Date; fromStr: string; toStr: string; label: string; key: string };

const make = (fromStr: string, toStr: string, label: string, key: string): DateRange => ({ from: istMidnight(fromStr), to: istMidnight(addDays(toStr, 1)), fromStr, toStr, label, key });
export const isDay = (s?: string): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export const daysIn = (range: DateRange) => Math.round((range.to.getTime() - range.from.getTime()) / DAY_MS);

export function resolveRange(params: { range?: string; from?: string; to?: string }, fallback = "30d"): DateRange {
  if (params.range === "custom" && isDay(params.from) && isDay(params.to) && params.from <= params.to) {
    const range = make(params.from, params.to, `${params.from} to ${params.to}`, "custom");
    if (daysIn(range) <= 732) return range;
  }
  const key = params.range && Object.hasOwn(PRESETS, params.range) ? params.range : fallback;
  const preset = PRESETS[key]!;
  const [from, to] = preset.days(todayIST());
  return make(from, to, preset.label, key);
}

/** The same number of days, right before the range. */
export function periodBefore(range: DateRange): DateRange {
  const days = daysIn(range);
  return make(addDays(range.fromStr, -days), addDays(range.fromStr, -1), "Period before", "before");
}
