"use client";

import { ArrowUpDown, ListFilter, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import { adButton, Button, Spinner } from "./button";
import { Popover } from "./popover";

export type Filter = { param: string; label: string } & ({ options: { value: string; label: string }[] } | { type: "date" | "text"; placeholder?: string });
export type Tab = { label: string; value: string; count?: number };

/**
 * Tabs, search, filters and sorting above a list. Everything lives in the page address,
 * so a filtered list can be bookmarked and the Back button works.
 */
export function IndexFilters({
  tabs,
  param = "view",
  search,
  filters = [],
  sorts,
  defaultSort,
}: {
  tabs?: Tab[];
  param?: string;
  /** Placeholder of the search box. Without it, there are only tabs. */
  search?: string;
  filters?: Filter[];
  sorts?: { value: string; label: string }[];
  defaultSort?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [busy, start] = useTransition();
  const active = filters.filter((f) => params.get(f.param));
  const [open, setOpen] = useState(!!params.get("q") || active.length > 0);
  const [text, setText] = useState(params.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const box = useRef<HTMLInputElement>(null);

  const change = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    start(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };
  const type = (value: string) => {
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => change({ q: value.trim() || null }), 350);
  };
  const show = () => {
    setOpen(true);
    setTimeout(() => box.current?.focus());
  };

  // "F" opens the search, as long as nobody is typing in a field.
  useEffect(() => {
    if (!search) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "f" || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest("input, textarea, select, dialog, [contenteditable]")) return;
      e.preventDefault();
      setOpen(true);
      setTimeout(() => box.current?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [search]);

  const view = params.get(param) ?? "";
  const tabHref = (value: string) => {
    const next = new URLSearchParams();
    if (value) next.set(param, value);
    return `${pathname}${next.size ? `?${next}` : ""}`;
  };
  const sort = params.get("sort") ?? defaultSort;

  return (
    <div className="border-b border-ad-line">
      {!open || tabs?.length ? (
        <div className={cn("flex items-center gap-2 px-2 py-1.5", open && "max-md:border-b max-md:border-ad-line")}>
          <nav aria-label="Views" className="no-bar flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {(tabs ?? [{ label: "All", value: "" }]).map((t) => (
              <Link
                key={t.value}
                href={tabHref(t.value)}
                replace
                scroll={false}
                aria-current={view === t.value ? "page" : undefined}
                className={cn("shrink-0 rounded-lg px-3 py-2 text-xs/4 font-[550] md:py-1.5", view === t.value ? "bg-black/[0.08] text-ad-text" : "text-ad-sub hover:bg-black/5 hover:text-ad-text")}
              >
                {t.label}
                {t.count ? <span className="ml-1.5 tabular-nums text-ad-sub">{t.count}</span> : null}
              </Link>
            ))}
          </nav>
          {busy && !open ? <Spinner className="text-ad-sub" /> : null}
          {!open && search ? (
            <button type="button" onClick={show} className={adButton({ className: "gap-1 px-2" })} aria-label="Search and filter" title="Search and filter (F)">
              <Search aria-hidden />
              <ListFilter aria-hidden />
            </button>
          ) : null}
          {sorts ? (
            <Popover
              trigger={(props) => (
                <button type="button" {...props} className={adButton({ size: "icon" })} aria-label="Sort" title="Sort">
                  <ArrowUpDown aria-hidden />
                </button>
              )}
            >
              {(close) => (
                <fieldset className="p-1.5">
                  <legend className="float-left mb-1 w-full px-1 text-xs font-semibold text-ad-sub">Sort by</legend>
                  <div className="clear-left grid gap-0.5">
                    {sorts.map((s) => (
                      <label key={s.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1.5 pr-3 hover:bg-black/5">
                        <input
                          type="radio"
                          name="sort"
                          checked={sort === s.value}
                          onChange={() => {
                            close();
                            change({ sort: s.value === defaultSort ? null : s.value });
                          }}
                          className="size-4 appearance-none rounded-full border border-ad-edge checked:border-[5px] checked:border-ad-text"
                        />
                        {s.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </Popover>
          ) : null}
        </div>
      ) : null}
      {open ? (
        <div className={cn("px-2 py-1.5", tabs?.length && "border-t border-ad-line max-md:border-t-0")}>
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ad-sub" />
              <input
                ref={box}
                type="search"
                aria-label={search}
                placeholder={search}
                value={text}
                onChange={(e) => type(e.target.value)}
                className="ad-control h-10 w-full rounded-lg border border-ad-edge bg-white pl-8.5 pr-9 placeholder:text-[#767676] hover:border-[#616161] md:h-8"
              />
              {busy ? <Spinner className="absolute right-3 top-1/2 -mt-1.75 text-ad-sub" /> : null}
            </div>
            <Button
              variant="quiet"
              onClick={() => {
                clearTimeout(timer.current);
                setText("");
                setOpen(false);
                if (params.get("q") || active.length) change(Object.fromEntries([["q", null], ...filters.map((f) => [f.param, null])]));
              }}
            >
              Cancel
            </Button>
          </div>
          {filters.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {filters.map((f) => (
                <FilterPill key={f.param} filter={f} value={params.get(f.param) ?? ""} onChange={(v) => change({ [f.param]: v })} />
              ))}
              {active.length ? (
                <Button variant="link" className="ml-1" onClick={() => change(Object.fromEntries(filters.map((f) => [f.param, null])))}>
                  Clear all
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function FilterPill({ filter, value, onChange }: { filter: Filter; value: string; onChange: (value: string | null) => void }) {
  const chosen = value ? ("options" in filter ? (filter.options.find((o) => o.value === value)?.label ?? value) : value) : null;
  return (
    <span className={cn("inline-flex items-center rounded-lg border text-xs/4 font-[550]", chosen ? "border-ad-line bg-black/[0.07]" : "border-dashed border-[#b5b5b5] text-ad-sub")}>
      <Popover
        align="start"
        className="w-60"
        trigger={(props) => (
          <button type="button" {...props} className="flex items-center gap-1 rounded-lg px-2 py-2 hover:text-ad-text md:py-1">
            {chosen ? (
              <>
                {filter.label}: {chosen}
              </>
            ) : (
              <>
                {filter.label}
                <Plus aria-hidden className="size-3.5" />
              </>
            )}
          </button>
        )}
      >
        {(close) =>
          "options" in filter ? (
            <ul>
              {filter.options.map((o) => (
                <li key={o.value}>
                  <button
                    type="button"
                    aria-pressed={o.value === value}
                    className={cn("w-full rounded-lg px-2 py-2 text-left hover:bg-black/5 md:py-1.5", o.value === value && "bg-black/[0.07] font-semibold")}
                    onClick={() => {
                      close();
                      onChange(o.value === value ? null : o.value);
                    }}
                  >
                    {o.label}
                  </button>
                </li>
              ))}
              {filter.options.length === 0 ? <li className="px-2 py-1.5 text-ad-sub">Nothing to choose from yet</li> : null}
            </ul>
          ) : (
            <form
              className="grid gap-2 p-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                close();
                onChange(String(new FormData(e.currentTarget).get("value") ?? "").trim() || null);
              }}
            >
              <label className="grid gap-1">
                {filter.label}
                <input name="value" type={filter.type} defaultValue={value} placeholder={filter.placeholder} className="ad-control h-10 rounded-lg border border-ad-edge px-2.5 md:h-8" />
              </label>
              <Button type="submit">Apply</Button>
            </form>
          )
        }
      </Popover>
      {chosen ? (
        <button type="button" aria-label={`Remove filter ${filter.label}`} onClick={() => onChange(null)} className="grid size-8 place-items-center rounded-lg hover:bg-black/10 md:size-6">
          <X aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </span>
  );
}
