"use client";

import { ArrowDown, ArrowUp, ChevronDown, Plus, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { IconButton } from "./picker";

/**
 * A card that opens and closes, for things most people fill in once. It says what is
 * inside while it is closed, and opens by itself when something in it needs correcting.
 */
export function Fold({ title, summary, invalid, defaultOpen, children, id }: { title: string; summary?: ReactNode; invalid?: boolean; defaultOpen?: boolean; children: ReactNode; id?: string }) {
  const region = useId();
  const [open, setOpen] = useState(!!defaultOpen);
  const [was, setWas] = useState(false);
  if (!!invalid !== was) {
    setWas(!!invalid);
    if (invalid) setOpen(true);
  }
  return (
    <section id={id} className={cn("min-w-0 rounded-xl bg-white shadow-ad-card", id && "scroll-mt-20")}>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={region} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left hover:bg-ad-hover">
          <span className="min-w-0 flex-1">
            <span className="block text-sm/5 font-semibold">{title}</span>
            {summary && !open ? <span className="mt-0.5 block truncate font-normal text-ad-sub">{summary}</span> : null}
          </span>
          <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-ad-sub transition-transform", open && "rotate-180")} />
        </button>
      </h2>
      <div id={region} hidden={!open} className="grid gap-4 px-4 pb-4 pt-0.5">
        {children}
      </div>
    </section>
  );
}

/** Rows that can be added and removed, for example the lines of a nutrition table. */
export function RowList<T>({
  label,
  hint,
  rows,
  onChange,
  blank,
  addLabel,
  removeLabel,
  max = 40,
  children,
  extra,
  heads,
  grid,
  movable,
  error,
}: {
  label: string;
  hint?: ReactNode;
  rows: T[];
  onChange: (rows: T[]) => void;
  blank: () => T;
  addLabel: string;
  removeLabel: (row: T, i: number) => string;
  max?: number;
  children: (row: T, set: (patch: Partial<T>) => void, i: number) => ReactNode;
  extra?: ReactNode;
  /** Column names, shown above the rows on larger screens. */
  heads?: string[];
  /** Column widths (a Tailwind class like "sm:grid-cols-[1fr_6rem]"). */
  grid: string;
  /** The order matters: rows can be moved up and down. */
  movable?: boolean;
  error?: string;
}) {
  const id = useId();
  const swap = (i: number, n: number) => {
    const next = [...rows];
    [next[i], next[n]] = [next[n]!, next[i]!];
    onChange(next);
  };
  return (
    <div role="group" aria-labelledby={id} className="min-w-0">
      <p id={id} className="font-medium">
        {label}
      </p>
      {hint ? <p className="mt-0.5 text-ad-sub">{hint}</p> : null}
      {error ? (
        <p role="alert" className="mt-0.5 text-ad-bad-ink">
          {error}
        </p>
      ) : null}
      {rows.length ? (
        <div className={cn("mt-2 grid gap-2", movable && "max-sm:gap-4")}>
          {heads ? (
            <div aria-hidden className={cn("mr-9 hidden gap-2 text-xs text-ad-sub sm:grid", grid)}>
              {heads.map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
          ) : null}
          {rows.map((row, i) => (
            <div key={i} className="flex items-start gap-1">
              <div className={cn("grid min-w-0 flex-1 gap-2", grid)}>{children(row, (patch) => onChange(rows.map((r, n) => (n === i ? { ...r, ...patch } : r))), i)}</div>
              {movable ? (
                <span className="flex flex-col sm:flex-row">
                  <IconButton label={`Move line ${i + 1} up`} disabled={i === 0} onClick={() => swap(i, i - 1)} className="mt-0.5">
                    <ArrowUp aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton label={`Move line ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => swap(i, i + 1)} className="mt-0.5 max-sm:hidden">
                    <ArrowDown aria-hidden className="size-4" />
                  </IconButton>
                </span>
              ) : null}
              <IconButton label={removeLabel(row, i)} onClick={() => onChange(rows.filter((_, n) => n !== i))} className="mt-0.5">
                <X aria-hidden className="size-4" />
              </IconButton>
            </div>
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {rows.length < max ? (
          <Button onClick={() => onChange([...rows, blank()])}>
            <Plus aria-hidden />
            {addLabel}
          </Button>
        ) : null}
        {extra}
      </div>
    </div>
  );
}
