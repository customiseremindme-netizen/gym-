"use client";

import { Clock, CornerDownLeft, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CatalogImage } from "@/lib/data/catalog";
import { isTone, type ToneName } from "@/lib/design/tones";
import { formatINR } from "@/lib/money";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { cn } from "@/lib/utils";
import { toneVars } from "@/components/ui/plot";
import { ProductPicture } from "@/components/ui/product-picture";

type Found = {
  total: number;
  products: { slug: string; title: string; pack: string; pricePaise: number; soldOut: boolean; image: CatalogImage | null; tone: ToneName }[];
  links: { label: string; kind: string; href: string; tone: string }[];
};
type Option = { key: string; href: string; term?: string };

const RECENT = "shop:searches";

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

/** Search with suggestions: products first, then categories and recipes. */
export function SearchBox({ placeholder, popular, className }: { placeholder: string; popular: { label: string; href: string; tone: ToneName }[]; className?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const term = query.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: Found | null) => {
          setFound(data);
          setActive(-1);
        })
        .catch(() => {});
    }, 160);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [term]);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);

  const go = useCallback(
    (href: string, remember?: string) => {
      if (remember) {
        try {
          localStorage.setItem(RECENT, JSON.stringify([remember, ...readRecent().filter((r) => r.toLowerCase() !== remember.toLowerCase())].slice(0, 5)));
        } catch {
          // Private browsing: nothing is remembered.
        }
      }
      setOpen(false);
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      router.push(href);
    },
    [router],
  );

  const typed = term.length >= 2;
  const shown = typed ? found : null;
  const options: Option[] = typed
    ? [...(shown?.products ?? []).map((p) => ({ key: `p-${p.slug}`, href: `/products/${p.slug}`, term })), ...(shown?.links ?? []).map((l) => ({ key: `l-${l.href}`, href: l.href, term }))]
    : [...recent.map((r) => ({ key: `r-${r}`, href: `/search?q=${encodeURIComponent(r)}`, term: r })), ...popular.map((p) => ({ key: `c-${p.href}`, href: p.href }))];
  const optionId = (i: number) => `${listId}-${i}`;
  const row = (i: number) => cn("flex w-full items-center gap-3 px-4 py-2 text-left", active === i ? "bg-wash" : "hover:bg-wash");
  let at = -1;

  return (
    <div ref={box} className={cn("relative", className)}>
      <form
        role="search"
        action="/search"
        onSubmit={(e) => {
          e.preventDefault();
          if (active >= 0 && options[active]) return go(options[active].href, options[active].term);
          if (term) go(`/search?q=${encodeURIComponent(term)}`, term);
        }}
        className="control flex h-11 items-center border border-line-strong bg-white focus-within:border-ink focus-within:outline-3 focus-within:outline-accent/60 lg:h-12"
      >
        <Search aria-hidden className="ml-3.5 size-5 shrink-0 text-muted" />
        <input
          ref={input}
          type="search"
          name="q"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setRecent(readRecent());
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") return setOpen(false);
            if (e.key === "Tab") return setOpen(false);
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            setOpen(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((i) => (options.length ? (i + step + options.length + (i === -1 && step === -1 ? 1 : 0)) % options.length : -1));
          }}
          role="combobox"
          aria-label="Search products"
          aria-expanded={open && options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={80}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-ink outline-none placeholder:text-muted"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              setFound(null);
              input.current?.focus();
            }}
            className="grid size-11 place-items-center text-muted hover:text-ink"
          >
            <X aria-hidden className="size-4" />
          </button>
        ) : null}
      </form>

      {open && (options.length > 0 || (typed && shown)) ? (
        <div className="box absolute inset-x-0 top-full z-50 mt-1.5 max-h-[70dvh] animate-pop overflow-y-auto bg-white py-2 shadow-pop">
          <ul id={listId} role="listbox" aria-label="Suggestions">
            {typed ? (
              <>
                {(shown?.products ?? []).map((p) => {
                  const i = ++at;
                  return (
                    <li key={p.slug} id={optionId(i)} role="option" aria-selected={active === i}>
                      <button type="button" tabIndex={-1} className={row(i)} onClick={() => go(`/products/${p.slug}`, term)}>
                        <span className="box size-12 shrink-0 overflow-hidden bg-(--tint)" style={toneVars(p.tone)}>
                          <ProductPicture image={p.image ? { ...p.image, alt: "" } : null} title={p.title} sizes={PHOTO_SHOWN.thumb} pad="p-1" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">{p.title}</span>
                          <span className="block text-sm text-muted">{p.soldOut ? "Sold out" : p.pack}</span>
                        </span>
                        <span className="narrow font-semibold tabular-nums text-ink">{formatINR(p.pricePaise)}</span>
                      </button>
                    </li>
                  );
                })}
                {(shown?.links ?? []).map((l) => {
                  const i = ++at;
                  return (
                    <li key={l.href} id={optionId(i)} role="option" aria-selected={active === i}>
                      <button type="button" tabIndex={-1} className={row(i)} onClick={() => go(l.href, term)}>
                        <span aria-hidden className="ml-3.5 mr-3 size-5 shrink-0 bg-(--bg)" style={toneVars(isTone(l.tone) ? l.tone : "leaf")} />
                        <span className="flex-1 truncate text-ink">{l.label}</span>
                        <span className="text-sm text-muted">{l.kind}</span>
                      </button>
                    </li>
                  );
                })}
              </>
            ) : (
              options.map((o) => {
                const i = ++at;
                const place = popular.find((p) => p.href === o.href);
                return (
                  <li key={o.key} id={optionId(i)} role="option" aria-selected={active === i}>
                    <button type="button" tabIndex={-1} className={row(i)} onClick={() => go(o.href, o.term)}>
                      {place ? <span aria-hidden className="size-5 shrink-0 bg-(--bg)" style={toneVars(place.tone)} /> : <Clock aria-hidden className="size-5 text-muted" />}
                      <span className="flex-1 truncate text-ink">{place?.label ?? o.term}</span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
          {typed && shown ? (
            shown.total > 0 ? (
              <button type="button" tabIndex={-1} onClick={() => go(`/search?q=${encodeURIComponent(term)}`, term)} className="mt-1 flex w-full items-center gap-2 border-t border-line px-4 pb-1.5 pt-3 text-left font-semibold text-leaf hover:underline">
                See all {shown.total} for “{term}” <CornerDownLeft aria-hidden className="size-4" />
              </button>
            ) : (
              <p className="px-4 py-3 text-muted">Nothing found for “{term}”. Try a shorter word, or the name in your language.</p>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
