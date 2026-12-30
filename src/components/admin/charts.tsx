"use client";

import { ChartLine, Minus, Table2, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { axisLabel, axisSteps, growth, showValue, tileValue, type Unit } from "@/lib/admin/format";
import { cn } from "@/lib/utils";

/**
 * Charts of the admin. One blue for the numbers being looked at, grey for the time before,
 * and every chart can be switched to a plain table.
 */
const BLUE = "#257de0";
const WASH = "#257de01a";
const GREY = "#b0b0b0";
const GRID = "#e7e7e7";
const BASE = "#c2c2c2";
/** Fixed order for charts with several kinds; checked for colour-blind readers. */
export const SERIES = ["#257de0", "#f47230", "#00b894"] as const;

/** `value` is null for moments that haven't come yet (the rest of today). */
export type Point = { label: string; value: number | null; before?: number | null };
type Cell = string | number;

const niceDay = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const isDay = (label: string) => /^\d{4}-\d{2}-\d{2}$/.test(label);
const short = (label: string) => (isDay(label) ? niceDay.format(new Date(`${label}T00:00:00Z`)) : label);
const long = (label: string) => (isDay(label) ? fullDay.format(new Date(`${label}T00:00:00Z`)) : label);

/** Up or down against the time before. Green or red only says whether that is good. */
export function Delta({ now, before, upIsGood = true, className }: { now: number; before: number; upIsGood?: boolean; className?: string }) {
  const g = growth(now, before);
  if (g === null) return <span className={cn("inline-flex items-center gap-1 text-xs text-ad-sub", className)}>{now > 0 ? "Nothing before" : "No change"}</span>;
  const flat = Math.abs(g) < 0.5;
  const good = g > 0 === upIsGood;
  const Icon = flat ? Minus : g > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium tabular-nums", flat ? "text-ad-sub" : good ? "text-[#006c10]" : "text-ad-bad-ink", className)}>
      <Icon aria-hidden className="size-3.5" />
      {flat ? "Same" : `${g > 0 ? "+" : "-"}${Math.abs(g) >= 1000 ? "999" : Math.round(Math.abs(g))}%`}
      <span className="sr-only"> against the time before</span>
    </span>
  );
}

/** A tiny line without axes, only to show the shape. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const top = Math.max(...values, 1);
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 30 - (v / top) * 28;
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden className={cn("h-8 w-20", className)}>
      <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={BLUE} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** One headline number. As a link it opens the details. */
export function StatTile({
  label,
  value,
  before,
  unit,
  spark,
  hint,
  href,
  upIsGood,
}: {
  label: string;
  value: number;
  before?: number;
  unit: Unit;
  spark?: number[];
  hint?: ReactNode;
  href?: string;
  upIsGood?: boolean;
}) {
  const body = (
    <>
      <span className="block truncate font-medium text-ad-sub">{label}</span>
      <span className="mt-1 flex items-end justify-between gap-2">
        <span className="min-w-0">
          <span className="block truncate text-xl/7 font-semibold" title={showValue(unit, value)}>
            {tileValue(unit, value)}
          </span>
          {before !== undefined ? <Delta now={value} before={before} upIsGood={upIsGood} /> : null}
          {hint ? <span className="block text-xs text-ad-sub">{hint}</span> : null}
        </span>
        {spark && spark.some((v) => v > 0) ? <Sparkline values={spark} /> : null}
      </span>
    </>
  );
  const look = "block min-w-0 rounded-xl bg-white p-3.5 shadow-ad-card";
  return href ? (
    <Link href={href} className={cn(look, "hover:bg-ad-hover")}>
      {body}
    </Link>
  ) : (
    <div className={look}>{body}</div>
  );
}

/** Title, legend, the switch to a table, and the drawing. */
export function ChartCard({
  title,
  hint,
  headline,
  legend,
  table,
  children,
  className,
}: {
  title: string;
  hint?: ReactNode;
  headline?: ReactNode;
  legend?: { label: string; color: string; line?: boolean }[];
  table: { headers: string[]; rows: Cell[][] };
  children: ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className={cn("min-w-0 rounded-xl bg-white p-4 shadow-ad-card", className)}>
      <figcaption className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm/5 font-semibold">{title}</h2>
          {hint ? <p className="text-ad-sub">{hint}</p> : null}
        </div>
        <button
          type="button"
          onClick={() => setAsTable(!asTable)}
          aria-pressed={asTable}
          aria-label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`}
          title={asTable ? "Show as a chart" : "Show as a table"}
          className="-mr-1.5 -mt-1.5 grid size-9 shrink-0 place-items-center rounded-lg text-ad-sub hover:bg-black/5 hover:text-ad-text md:size-7"
        >
          {asTable ? <ChartLine aria-hidden className="size-4" /> : <Table2 aria-hidden className="size-4" />}
        </button>
      </figcaption>
      {headline ? <div className="mt-1">{headline}</div> : null}
      {asTable ? (
        <DataTable headers={table.headers} rows={table.rows} className="mt-3 max-h-80" />
      ) : (
        <>
          <div className="mt-3">{children}</div>
          {legend?.length ? (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ad-sub">
              {legend.map((l) => (
                <li key={l.label} className="flex items-center gap-1.5">
                  <span aria-hidden className={cn("shrink-0", l.line ? "h-0.5 w-3.5 rounded-full" : "size-2.5 rounded-[3px]")} style={{ background: l.color }} />
                  {l.label}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </figure>
  );
}

export function DataTable({ headers, rows, className }: { headers: string[]; rows: Cell[][]; className?: string }) {
  return (
    <div className={cn("overflow-auto rounded-lg border border-ad-line", className)} tabIndex={0} role="region" aria-label="Table">
      <table className="w-full border-collapse text-left">
        <thead className="sticky top-0 bg-ad-hover text-xs text-ad-sub">
          <tr>
            {headers.map((h, i) => (
              <th key={h} scope="col" className={cn("whitespace-nowrap px-3 py-2 font-[550]", i > 0 && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-ad-line">
              {r.map((c, j) => (
                <td key={j} className={cn("px-3 py-1.5", j > 0 && "whitespace-nowrap text-right tabular-nums")}>
                  {j === 0 ? short(String(c)) : c}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="px-3 py-6 text-center text-ad-sub">
                Nothing in this time
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

/** Which position a pointer or the arrow keys are at. */
function useCursor(count: number) {
  const [at, setAt] = useState<number | null>(null);
  return {
    at: at !== null && at < count ? at : null,
    bind: {
      tabIndex: 0,
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const box = e.currentTarget.getBoundingClientRect();
        setAt(Math.max(0, Math.min(count - 1, Math.round(((e.clientX - box.left) / box.width) * (count - 1)))));
      },
      onPointerLeave: () => setAt(null),
      onBlur: () => setAt(null),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (e.key === "Escape") setAt(null);
        if (e.key === "Home") setAt(0);
        if (e.key === "End") setAt(count - 1);
        if (!step && e.key !== "Home" && e.key !== "End") return;
        e.preventDefault();
        if (step) setAt((now) => Math.max(0, Math.min(count - 1, now === null ? count - 1 : now + step)));
      },
    },
  };
}

function Tip({ at, count, children }: { at: number; count: number; children: ReactNode }) {
  const share = count > 1 ? at / (count - 1) : 0.5;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -top-1 z-10 w-max max-w-56 rounded-lg bg-white px-2.5 py-2 text-xs shadow-ad-pop"
      style={share > 0.5 ? { right: `calc(${(1 - share) * 100}% + 10px)` } : { left: `calc(${share * 100}% + 10px)` }}
    >
      {children}
    </div>
  );
}

/**
 * Change over time: this period as a line, the period before in grey. With `open` the
 * last moment isn't over yet: its stretch is dashed, so it doesn't look like a fall.
 */
export function LineChart({ points, unit, label, names = ["This period", "Period before"], height = 200, open }: { points: Point[]; unit: Unit; label: string; names?: [string, string]; height?: number; open?: boolean }) {
  const { at, bind } = useCursor(points.length);
  const speech = useId();
  const compare = points.some((p) => p.before !== undefined && p.before !== null);
  const steps = axisSteps(Math.max(0, ...points.flatMap((p) => [p.value ?? 0, p.before ?? 0])), unit);
  const top = steps[steps.length - 1]!;
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * 100 : 50);
  const y = (v: number) => 100 - (v / top) * 100;
  const line = (pick: (p: Point) => number | null | undefined, from = 0, to = points.length - 1) =>
    points
      .map((p, i) => ({ i, v: pick(p) }))
      .filter((p): p is { i: number; v: number } => typeof p.v === "number" && p.i >= from && p.i <= to)
      .map((p) => `${x(p.i)},${y(p.v)}`)
      .join(" ");
  const now = at === null ? null : points[at]!;
  const marks = points.length <= 1 ? [0] : points.length < 6 ? points.map((_, i) => i) : [0, 1, 2, 3, 4].map((k) => Math.round((k * (points.length - 1)) / 4));
  const last = points.findLastIndex((p) => p.value !== null);
  const dashed = open && last > 0;

  return (
    <div className="flex gap-2">
      <div aria-hidden className="relative w-max shrink-0 text-right text-xs tabular-nums text-ad-sub" style={{ height }}>
        {/* Keeps the column as wide as its widest label. */}
        <span className="invisible block h-0">{steps.map((s) => axisLabel(unit, s, top)).reduce((a, b) => (b.length > a.length ? b : a), "")}</span>
        {steps.map((s) => (
          <span key={s} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(s)}%` }}>
            {axisLabel(unit, s, top)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative cursor-crosshair touch-pan-y rounded" style={{ height }} role="group" aria-label={`${label}. Use the arrow keys to read each point.`} aria-describedby={speech} {...bind}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
            {steps.map((s) => (
              <line key={s} x1="0" x2="100" y1={y(s)} y2={y(s)} stroke={s === 0 ? BASE : GRID} strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            {!compare && last > 0 ? <polygon points={`0,100 ${line((p) => p.value)} ${x(last)},100`} fill={WASH} /> : null}
            {compare ? <polyline points={line((p) => p.before)} fill="none" stroke={GREY} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" /> : null}
            <polyline points={line((p) => p.value, 0, dashed ? last - 1 : last)} fill="none" stroke={BLUE} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            {dashed ? <polyline points={line((p) => p.value, last - 1, last)} fill="none" stroke={BLUE} strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" /> : null}
            {at !== null ? <line x1={x(at)} x2={x(at)} y1="0" y2="100" stroke={BASE} strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
          </svg>
          {now ? (
            <>
              {typeof now.before === "number" ? <Dot x={x(at!)} y={y(now.before)} color={GREY} /> : null}
              {now.value !== null ? <Dot x={x(at!)} y={y(now.value)} color={BLUE} /> : null}
              <Tip at={at!} count={points.length}>
                <p className="mb-1 text-ad-sub">
                  {long(now.label)}
                  {dashed && at === last ? ", so far" : ""}
                </p>
                {now.value !== null ? <TipRow color={BLUE} value={showValue(unit, now.value)} name={compare ? names[0] : label} /> : null}
                {typeof now.before === "number" ? <TipRow color={GREY} value={showValue(unit, now.before)} name={names[1]} /> : null}
              </Tip>
            </>
          ) : last >= 0 ? (
            <Dot x={x(last)} y={y(points[last]!.value!)} color={BLUE} />
          ) : null}
        </div>
        <div aria-hidden className="relative mt-1.5 h-4 text-xs text-ad-sub">
          {marks.map((i, k) => (
            <span
              key={i}
              className={cn("absolute whitespace-nowrap", points.length >= 6 && (k === 1 || k === 3) && "max-sm:hidden")}
              style={{ left: `${x(i)}%`, transform: `translateX(${points.length === 1 ? "-50%" : i === 0 ? "0" : i === points.length - 1 ? "-100%" : "-50%"})` }}
            >
              {short(points[i]?.label ?? "")}
            </span>
          ))}
        </div>
        <p id={speech} aria-live="polite" className="sr-only">
          {now ? `${long(now.label)}: ${now.value === null ? "not yet" : showValue(unit, now.value)}${typeof now.before === "number" ? `, before ${showValue(unit, now.before)}` : ""}` : ""}
        </p>
      </div>
    </div>
  );
}

const Dot = ({ x, y, color }: { x: number; y: number; color: string }) => (
  <span aria-hidden className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: `${x}%`, top: `${y}%`, background: color }} />
);
const TipRow = ({ color, value, name }: { color: string; value: string; name: string }) => (
  <p className="flex items-center gap-1.5">
    <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: color }} />
    <span className="font-semibold tabular-nums">{value}</span>
    <span className="truncate text-ad-sub">{name}</span>
  </p>
);

/** Ranked bars, largest first: the name, its bar, and the amount at the end. */
export function BarList({ rows, unit, empty = "Nothing in this time", share }: { rows: { label: string; value: number; href?: string; hint?: string }[]; unit: Unit; empty?: string; /** Also show each row's share of this total. */ share?: number }) {
  if (!rows.length) return <p className="py-6 text-center text-ad-sub">{empty}</p>;
  const top = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="grid gap-2.5">
      {rows.map((r) => {
        const part = share ? `${Math.round((r.value / share) * 100)}%` : null;
        return (
          <li key={r.label} className="group" title={`${r.label}: ${showValue(unit, r.value)}${part ? ` (${part})` : ""}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">
                {r.href ? (
                  <Link href={r.href} className="underline-offset-2 hover:underline">
                    {r.label}
                  </Link>
                ) : (
                  r.label
                )}
                {r.hint ? <span className="ml-1.5 text-ad-sub">{r.hint}</span> : null}
              </span>
              <span className="shrink-0 font-medium tabular-nums">
                {showValue(unit, r.value)}
                {part ? <span className="ml-1.5 inline-block w-10 text-right font-normal text-ad-sub">{part}</span> : null}
              </span>
            </div>
            <div className="mt-1 h-2">
              <div className="h-full rounded-r-[4px] transition-opacity group-hover:opacity-80" style={{ width: `${Math.max(r.value > 0 ? 0.8 : 0, (r.value / top) * 100)}%`, background: BLUE }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Columns for a short row of moments, such as visitors per minute. */
export function ColumnChart({ values, labels, unit, label, height = 96 }: { values: number[]; labels: string[]; unit: Unit; label: string; height?: number }) {
  const { at, bind } = useCursor(values.length);
  const top = Math.max(...values, unit === "count" ? 4 : 1);
  return (
    <div>
      <div className="relative" style={{ height }} role="group" aria-label={`${label}. Use the arrow keys to read each column.`} {...bind}>
        <div className="flex size-full items-end gap-0.5 border-b" style={{ borderColor: BASE }}>
          {values.map((v, i) => (
            <div key={i} className="flex h-full min-w-0 flex-1 items-end justify-center">
              <div className="w-full max-w-6 rounded-t-[4px] transition-opacity" style={{ height: v ? `max(3px, ${(v / top) * 100}%)` : 0, background: BLUE, opacity: at === null || at === i ? 1 : 0.55 }} />
            </div>
          ))}
        </div>
        {at !== null ? (
          <Tip at={at} count={values.length}>
            <TipRow color={BLUE} value={showValue(unit, values[at]!)} name={labels[at]!} />
          </Tip>
        ) : null}
      </div>
      <div aria-hidden className="mt-1.5 flex justify-between text-xs text-ad-sub">
        <span>{labels[0]}</span>
        <span>{labels[labels.length - 1]}</span>
      </div>
      <p aria-live="polite" className="sr-only">
        {at !== null ? `${labels[at]}: ${showValue(unit, values[at]!)}` : ""}
      </p>
    </div>
  );
}

/** One whole split into two or three parts, with each part's figure beside its name. */
export function SplitBar({ parts, unit }: { parts: { label: string; value: number; hint?: string }[]; unit: Unit }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return <p className="py-6 text-center text-ad-sub">Nothing in this time</p>;
  const share = (v: number) => `${Math.round((v / total) * 100)}%`;
  return (
    <div>
      <div className="flex h-2 gap-0.5" role="img" aria-label={parts.map((p) => `${p.label}: ${showValue(unit, p.value)}, ${share(p.value)}`).join("; ")}>
        {parts.map((p, i) =>
          p.value > 0 ? <div key={p.label} title={`${p.label}: ${showValue(unit, p.value)} (${share(p.value)})`} className="first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, background: SERIES[i] }} /> : null,
        )}
      </div>
      <ul className="mt-3 grid gap-2">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-baseline gap-2">
            <span aria-hidden className="size-2.5 shrink-0 translate-y-px rounded-[3px]" style={{ background: SERIES[i] }} />
            <span className="min-w-0 flex-1">
              {p.label}
              {p.hint ? <span className="ml-1.5 text-ad-sub">{p.hint}</span> : null}
            </span>
            <span className="font-medium tabular-nums">{showValue(unit, p.value)}</span>
            <span className="w-10 text-right tabular-nums text-ad-sub">{share(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
