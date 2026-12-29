"use client";

import { SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import type { Facet, ListingState } from "@/lib/commerce/listing";
import { cn, pluralize } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

type Props = {
  path: string;
  keep: Record<string, string>;
  state: ListingState;
  defaultSort: string;
  sorts: readonly { value: string; label: string }[];
  facets: Facet[];
  total: number;
  active: number;
  clearHref: string;
  chips: ReactNode;
  children: ReactNode;
};

/** The filters as a plain form: works without JavaScript, and changes at once with it. */
function Filters({ facets, state, idPrefix }: { facets: Facet[]; state: ListingState; idPrefix: string }) {
  const chosen = (f: Facet, value: string) => state[f.group].includes(value);
  return (
    <div className="divide-y divide-line">
      <div className="space-y-2.5 pb-5">
        {(
          [
            ["stock", "In stock only", state.stock],
            ["offer", "On offer", state.offer],
          ] as const
        ).map(([name, label, on]) => (
          <label key={name} htmlFor={`${idPrefix}-${name}`} className="flex min-h-6 items-center gap-3 text-ink">
            <input id={`${idPrefix}-${name}`} type="checkbox" name={name} value="1" defaultChecked={on} className="size-5 shrink-0 accent-leaf" />
            {label}
          </label>
        ))}
      </div>
      {facets.map((f) => (
        <fieldset key={f.group} className="py-5">
          <legend className="float-left mb-3 w-full font-semibold text-ink">{f.title}</legend>
          <div className={cn("clear-both space-y-2.5", f.options.length > 9 && "max-h-72 overflow-y-auto overscroll-contain pr-2")}>
            {f.options.map((o) => (
              <label key={o.value} htmlFor={`${idPrefix}-${f.group}-${o.value}`} className={cn("flex min-h-6 items-center gap-3", o.count === 0 && !chosen(f, o.value) ? "text-muted" : "text-ink")}>
                <input id={`${idPrefix}-${f.group}-${o.value}`} type="checkbox" name={f.group} value={o.value} defaultChecked={chosen(f, o.value)} className="size-5 shrink-0 accent-leaf" />
                <span className="flex-1">{o.label}</span>
                <span className="text-sm tabular-nums text-muted">{o.count}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export function ListingFrame({ path, keep, state, defaultSort, sorts, facets, total, active, clearHref, chips, children }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, startLoading] = useTransition();
  const top = useRef<HTMLDivElement>(null);
  const filters = useRef<HTMLFormElement>(null);

  const go = (form: HTMLFormElement, sort = state.sort) => {
    const q = new URLSearchParams(keep);
    for (const [name, value] of new FormData(form)) if (typeof value === "string" && value && !(name in keep) && name !== "sort") q.append(name, value);
    if (sort !== defaultSort) q.set("sort", sort);
    const text = q.toString();
    startLoading(() => router.replace(text ? `${path}?${text}` : path, { scroll: false }));
    // Far down a long list the first results would be out of sight.
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: "start" });
  };
  const signature = JSON.stringify([state.in, state.diet, state.price, state.from, state.brand, state.stock, state.offer]);
  const hidden = (
    <>
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
    </>
  );
  const noFilters = facets.length === 0;

  return (
    <div ref={top} className="wrap-site mt-7 scroll-mt-32 lg:mt-9 lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-10">
      <aside aria-label="Filters" className="hidden lg:block">
        <form ref={filters} key={signature} action={path} onChange={(e) => go(e.currentTarget)} onSubmit={(e) => (e.preventDefault(), go(e.currentTarget))} className="sticky top-36 max-h-[calc(100dvh-10rem)] overflow-y-auto overscroll-contain pr-3">
          {hidden}
          {noFilters ? null : <h2 className="display-md mb-4 text-xl">Filter</h2>}
          <Filters facets={facets} state={state} idPrefix="side" />
          <noscript>
            <button className="control mt-4 h-11 bg-ink px-5 font-semibold text-on-ink">Show products</button>
          </noscript>
        </form>
      </aside>
      <div className="min-w-0">
        <div className="mb-5 grid grid-cols-2 items-center gap-3 lg:flex lg:justify-between">
          <p aria-live="polite" className="order-last col-span-2 text-[1.05rem] text-ink lg:order-none">
            <strong className="font-semibold tabular-nums">{pluralize(total, "product")}</strong>
          </p>
          <Button variant="outline" size="sm" className="h-11 border-line-strong lg:hidden" onClick={() => setOpen(true)}>
            <SlidersHorizontal aria-hidden className="size-4.5" /> Filter{active ? ` (${active})` : ""}
          </Button>
          <form action={path}>
            {hidden}
            <label className="flex items-center gap-2">
              <span className="sr-only lg:not-sr-only lg:text-muted">Sort by</span>
              <select
                name="sort"
                key={state.sort}
                defaultValue={state.sort}
                onChange={(e) => go(filters.current!, e.target.value)}
                className="control h-11 w-full appearance-none lg:w-auto border border-line-strong bg-white bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2216%22%20height=%2216%22%20fill=%22none%22%20stroke=%22%2314241b%22%20stroke-width=%222%22%3E%3Cpath%20d=%22m4%206%204%204%204-4%22/%3E%3C/svg%3E')] bg-[right_0.7rem_center] bg-no-repeat pl-3 pr-9 font-semibold text-ink hover:border-ink"
              >
                {sorts.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </form>
        </div>
        {chips}
        <div aria-busy={loading} className={cn("transition-opacity duration-200", loading && "pointer-events-none opacity-45")}>
          {children}
        </div>
      </div>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        side="bottom"
        title="Filter"
        footer={
          <div className="flex gap-3">
            <Button
              variant="outline"
              disabled={!active}
              onClick={() => {
                startLoading(() => router.replace(clearHref, { scroll: false }));
              }}
            >
              Clear all
            </Button>
            <Button variant="primary" className="flex-1" onClick={() => setOpen(false)}>
              {loading ? "Counting…" : `Show ${pluralize(total, "product")}`}
            </Button>
          </div>
        }
      >
        <form key={signature} action={path} onChange={(e) => go(e.currentTarget)} className="px-5 pt-5">
          <Filters facets={facets} state={state} idPrefix="sheet" />
        </form>
      </Sheet>
    </div>
  );
}
