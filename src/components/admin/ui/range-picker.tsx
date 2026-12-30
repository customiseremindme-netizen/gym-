"use client";

import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { RANGE_PRESETS } from "@/lib/admin/date-range";
import { rangeText } from "@/lib/admin/format";
import { cn } from "@/lib/utils";
import { adButton, Button, Spinner } from "./button";
import { TextField } from "./fields";
import { Popover } from "./popover";

const TWO_YEARS = 731 * 86_400_000;

/** Chooses the days a page looks at. The choice lives in the page address, so it can be shared and bookmarked. */
export function RangePicker({ range, today }: { range: { key: string; label: string; fromStr: string; toStr: string }; today: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [waiting, start] = useTransition();
  const [from, setFrom] = useState(range.fromStr);
  const [to, setTo] = useState(range.toStr);
  const [seen, setSeen] = useState(range.fromStr + range.toStr);
  if (seen !== range.fromStr + range.toStr) {
    setSeen(range.fromStr + range.toStr);
    setFrom(range.fromStr);
    setTo(range.toStr);
  }
  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    start(() => router.push(`${path}?${next}`, { scroll: false }));
  };
  const problem = !from || !to ? "Choose both days" : from > to ? "The first day is after the last one" : Date.parse(to) - Date.parse(from) > TWO_YEARS ? "Choose two years at most" : null;

  return (
    <Popover
      className="w-72"
      trigger={(props) => (
        <button type="button" {...props} className={adButton()}>
          {waiting ? <Spinner /> : <CalendarDays aria-hidden />}
          {range.key === "custom" ? rangeText(range) : range.label}
          <ChevronDown aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <>
          <ul>
            {RANGE_PRESETS.map((p) => (
              <li key={p.key}>
                <button
                  type="button"
                  aria-pressed={range.key === p.key}
                  onClick={() => {
                    close();
                    go({ range: p.key, from: null, to: null });
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left hover:bg-black/5 focus-visible:bg-black/5 md:py-1.5"
                >
                  {p.label}
                  <Check aria-hidden className={cn("size-4", range.key !== p.key && "invisible")} />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-1.5 grid gap-2 border-t border-ad-line p-2 pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (problem) return;
              close();
              go({ range: "custom", from, to });
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              <TextField label="From" type="date" value={from} onChange={setFrom} max={today} />
              <TextField label="To" type="date" value={to} onChange={setTo} max={today} />
            </div>
            {problem ? <p className="text-ad-bad-ink">{problem}</p> : null}
            <Button type="submit" variant="primary" disabled={!!problem}>
              Show these days
            </Button>
          </form>
        </>
      )}
    </Popover>
  );
}
