import { formatINR } from "@/lib/money";

/** What a number on a chart or tile stands for. */
export type Unit = "money" | "count" | "percent";

/** The exact value, for tooltips and tables. Money is in paise. */
export function showValue(unit: Unit, value: number): string {
  if (unit === "money") return formatINR(Math.round(value));
  if (unit === "percent") return `${(Math.round(value * 100) / 100).toLocaleString("en-IN")}%`;
  return Math.round(value).toLocaleString("en-IN");
}

const trim = (n: number) => String(Math.round(n * 10) / 10);
function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e7) return `${trim(n / 1e7)}Cr`;
  if (a >= 1e5) return `${trim(n / 1e5)}L`;
  if (a >= 1e3) return `${trim(n / 1e3)}K`;
  return trim(n);
}

/** Big numbers on tiles: exact as long as they fit, then shortened (₹12.4L). */
export function tileValue(unit: Unit, value: number): string {
  const units = unit === "money" ? value / 100 : value;
  if (unit === "percent" || Math.abs(units) < 1e6) return showValue(unit, unit === "money" ? Math.round(value / 100) * 100 : value);
  return `${unit === "money" ? "₹" : ""}${compact(units)}`;
}

/** Round steps for an axis from 0 to at least `max`: [0, 500, 1000, 1500]. An empty chart still gets a sensible axis. */
export function axisSteps(max: number, unit: Unit): number[] {
  const top = Math.max(max, unit === "money" ? 100_00 : 4);
  const raw = top / 4;
  const size = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * size).find((s) => s >= raw)!;
  if (unit === "count") step = Math.max(1, Math.ceil(step));
  const steps: number[] = [];
  for (let v = 0; v < top + step; v += step) steps.push(Math.round(v * 1000) / 1000);
  return steps;
}

/** Labels for those steps: in full below 10,000, shortened from there on. */
export function axisLabel(unit: Unit, value: number, largest: number): string {
  const units = unit === "money" ? value / 100 : value;
  const most = unit === "money" ? largest / 100 : largest;
  if (unit === "percent") return `${trim(units)}%`;
  return `${unit === "money" ? "₹" : ""}${most < 10_000 ? units.toLocaleString("en-IN") : compact(units)}`;
}

/** Growth against the time before, in percent, or null when there is nothing to compare with. */
export const growth = (now: number, before: number): number | null => (before > 0 ? ((now - before) / before) * 100 : null);

const IST = "Asia/Kolkata";
const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: IST });
const dayMonth = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: IST });
const dayMonthYear = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST });

/** "Today at 3:45 pm", "Yesterday at 9:10 am", "12 Dec at 6:20 pm", "4 Mar 2025". India time. */
export function whenText(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const day = dayKey.format(date);
  const time = clock.format(date).replace(/\s?([ap])\.?m\.?/i, (_, x: string) => ` ${x.toLowerCase()}m`);
  if (day === dayKey.format(now)) return `Today at ${time}`;
  if (day === dayKey.format(new Date(now.getTime() - 86_400_000))) return `Yesterday at ${time}`;
  return day.slice(0, 4) === dayKey.format(now).slice(0, 4) ? `${dayMonth.format(date)} at ${time}` : dayMonthYear.format(date);
}

/** The same inside a sentence: "sent today at 3:45 pm". */
export const whenInText = (iso: string | null | undefined): string => whenText(iso).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase());

/** A plain day (YYYY-MM-DD) as "12 Dec 2026". */
export const dayText = (day: string | null | undefined) => (day ? dayMonthYear.format(new Date(`${day.slice(0, 10)}T06:00:00+05:30`)) : "");

/** The days of a report in words: "1 Dec to 30 Dec 2026", or "30 Dec 2026" for one day. */
export function rangeText({ fromStr, toStr }: { fromStr: string; toStr: string }): string {
  if (fromStr === toStr) return dayText(fromStr);
  const sameYear = fromStr.slice(0, 4) === toStr.slice(0, 4);
  return `${sameYear ? dayMonth.format(new Date(`${fromStr}T06:00:00+05:30`)) : dayText(fromStr)} to ${dayText(toStr)}`;
}
