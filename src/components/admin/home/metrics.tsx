"use client";

import { useState } from "react";
import type { Metric } from "@/lib/admin/overview";
import { showValue, tileValue } from "@/lib/admin/format";
import { cn } from "@/lib/utils";
import { ChartCard, Delta, LineChart, Sparkline } from "../charts";

/** Headline numbers that switch the chart below them. */
export function Metrics({ metrics, period, open }: { metrics: Metric[]; period: string; /** The last day or hour isn't over yet. */ open?: boolean }) {
  const [key, setKey] = useState(metrics[0]!.key);
  const current = metrics.find((m) => m.key === key) ?? metrics[0]!;
  return (
    <div className="grid min-w-0 gap-3">
      <div className={cn("grid grid-cols-2 gap-1 rounded-xl bg-white p-1.5 shadow-ad-card", metrics.length > 4 ? "md:grid-cols-5" : "md:grid-cols-4")} role="group" aria-label={`Numbers for: ${period}`}>
        {metrics.map((m, i) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={m.key === key}
            onClick={() => setKey(m.key)}
            className={cn("min-w-0 rounded-lg px-3 py-2 text-left", m.key === key ? "bg-black/[0.06]" : "hover:bg-ad-hover", metrics.length % 2 === 1 && i === metrics.length - 1 && "max-md:col-span-2")}
          >
            <span className="block truncate font-medium text-ad-sub">{m.label}</span>
            <span className="mt-0.5 flex items-end justify-between gap-1.5">
              <span className="min-w-0">
                <span className="block truncate text-lg/6 font-semibold" title={showValue(m.unit, m.value)}>
                  {tileValue(m.unit, m.value)}
                </span>
                <Delta now={m.value} before={m.before} />
              </span>
              <Sparkline values={m.points.map((p) => p.value ?? 0)} className="h-7 w-14 max-[400px]:hidden" />
            </span>
          </button>
        ))}
      </div>
      <ChartCard
        title={current.label}
        hint={current.hint}
        legend={[
          { label: period, color: "#257de0", line: true },
          { label: "Period before", color: "#b0b0b0", line: true },
        ]}
        table={{
          headers: ["When", current.label, "Period before"],
          rows: current.points.map((p) => [p.label, p.value === null ? "" : showValue(current.unit, p.value), typeof p.before === "number" ? showValue(current.unit, p.before) : ""]),
        }}
      >
        <LineChart points={current.points} unit={current.unit} label={current.label} names={[period, "Period before"]} open={open} />
      </ChartCard>
    </div>
  );
}
