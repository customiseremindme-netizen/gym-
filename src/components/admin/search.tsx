"use client";

import { CornerDownLeft, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { SearchGroup, SearchHit } from "@/lib/admin/alerts";
import { ADMIN_NAV, SETTINGS_NAV } from "@/lib/admin/nav";
import type { Permission } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { NAV_ICONS } from "./icons";
import { Spinner } from "./ui/button";
import { Thumb } from "./ui/thumb";

type Place = SearchHit & { icon: string; words: string };

/** Every page of the admin and the most common tasks, findable by name. */
function placesFor(can: ReadonlySet<string>): Place[] {
  const tasks: (Place & { permission: Permission })[] = [
    { label: "Add product", href: "/admin/products/new", icon: "products", words: "new create item", permission: "products.write" },
    { label: "Create order", href: "/admin/orders/new", icon: "orders", words: "new add phone order draft", permission: "orders.write" },
    { label: "Create discount", href: "/admin/discounts/new", icon: "discounts", words: "new add coupon offer code", permission: "marketing.write" },
    { label: "Issue gift card", href: "/admin/products/gift-cards/new", icon: "discounts", words: "new voucher", permission: "giftcards.write" },
    { label: "Import products", href: "/admin/products/import", icon: "products", words: "csv excel upload", permission: "products.write" },
    { label: "Write a recipe", href: "/admin/content/recipes/new", icon: "content", words: "new add", permission: "content.write" },
    { label: "Write an article", href: "/admin/content/journal/new", icon: "content", words: "new add blog post", permission: "content.write" },
  ];
  const nav = ADMIN_NAV.filter((n) => can.has(n.permission)).flatMap((n) => [
    { label: n.label, href: n.href, icon: n.icon, words: "" },
    ...(n.children ?? []).filter((c) => can.has(c.permission ?? n.permission)).map((c) => ({ label: c.label, hint: n.label, href: c.href, icon: n.icon, words: "" })),
  ]);
  const settings = SETTINGS_NAV.filter((s) => can.has(s.permission)).map((s) => ({ label: s.label, hint: "Settings", href: s.href, icon: s.icon, words: `${s.hint} settings` }));
  return [...tasks.filter((t) => can.has(t.permission)), ...nav, ...settings];
}

/** The search in the top bar (Ctrl K): orders, products, customers, and every admin page. */
export function AdminSearch({ perms }: { perms: string[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ q: string; groups: SearchGroup[] } | null>(null);
  const [at, setAt] = useState(0);
  const places = useMemo(() => placesFor(new Set(perms)), [perms]);
  const q = text.trim();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    if (q.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const answer = await fetch(`/api/admin/search?q=${encodeURIComponent(q)}`, { signal: stop.signal });
        const data = answer.ok ? ((await answer.json()) as { groups: SearchGroup[] }) : { groups: [] };
        setFound({ q, groups: data.groups });
      } catch {
        // A newer search replaced this one, or the connection dropped: the next letter tries again.
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [q]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const pages = words.length ? places.filter((p) => words.every((w) => `${p.label} ${p.hint ?? ""} ${p.words}`.toLowerCase().includes(w))).slice(0, 6) : places.slice(0, 7);
  const groups: { label: string; hits: (SearchHit & { icon?: string })[] }[] = [
    ...(q.length >= 2 && found ? found.groups : []),
    ...(pages.length ? [{ label: words.length ? "Admin pages" : "Quick actions", hits: pages }] : []),
  ];
  const flat = groups.flatMap((g) => g.hits);
  const current = Math.min(at, Math.max(0, flat.length - 1));
  const waiting = q.length >= 2 && found?.q !== q;

  const close = () => {
    setOpen(false);
    setText("");
    setFound(null);
    setAt(0);
  };
  const go = (hit: SearchHit | undefined) => {
    if (!hit) return;
    close();
    router.push(hit.href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 w-9 items-center gap-2 rounded-lg bg-white/10 px-2.5 text-[#cfcfcf] hover:bg-white/15 max-sm:justify-center sm:w-full sm:max-w-[34rem] md:h-8"
        aria-label="Search the admin"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="flex-1 truncate text-left max-sm:sr-only">Search</span>
        <kbd className="hidden rounded bg-white/10 px-1.5 text-[0.6875rem] font-medium sm:block">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search the admin"
        onClose={close}
        onMouseDown={(e) => {
          if (e.target === dialog.current) close();
        }}
        className="fixed inset-0 h-dvh w-full overflow-hidden bg-white p-0 text-ad-text shadow-ad-pop sm:mx-auto sm:mt-2 sm:h-auto sm:max-h-[min(36rem,90dvh)] sm:max-w-[40rem] sm:rounded-2xl"
      >
        {open ? (
          <div className="flex h-full max-h-[inherit] flex-col">
            <div className="flex items-center gap-2 border-b border-ad-line px-3">
              <Search aria-hidden className="size-4.5 shrink-0 text-ad-sub" />
              <input
                autoFocus
                type="search"
                role="combobox"
                aria-expanded
                aria-controls={list}
                aria-activedescendant={flat.length ? `${list}-${current}` : undefined}
                aria-label="Search orders, products, customers and settings"
                placeholder="Search orders, products, customers, settings"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setAt(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const next = (current + (e.key === "ArrowDown" ? 1 : flat.length - 1)) % Math.max(1, flat.length);
                    setAt(next);
                    document.getElementById(`${list}-${next}`)?.scrollIntoView({ block: "nearest" });
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    go(flat[current]);
                  }
                }}
                className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none"
              />
              {waiting ? <Spinner className="text-ad-sub" /> : null}
              <button type="button" onClick={close} aria-label="Close search" className="grid size-9 place-items-center rounded-lg hover:bg-black/5">
                <X aria-hidden className="size-4.5" />
              </button>
            </div>
            <div id={list} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
              {groups.map((g) => (
                <div key={g.label} role="group" aria-label={g.label} className="mb-1.5">
                  <p className="px-2 py-1 text-xs font-semibold text-ad-sub">{g.label}</p>
                  {g.hits.map((hit) => {
                    const i = flat.indexOf(hit);
                    const Icon = hit.icon ? NAV_ICONS[hit.icon] : null;
                    return (
                      <div
                        key={hit.href}
                        id={`${list}-${i}`}
                        role="option"
                        aria-selected={i === current}
                        onMouseMove={() => i !== at && setAt(i)}
                        onClick={() => go(hit)}
                        className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 md:py-1.5", i === current && "bg-black/[0.06]")}
                      >
                        {hit.image !== undefined ? <Thumb url={hit.image} name={hit.label} size="sm" /> : Icon ? <Icon aria-hidden className="mx-2 size-4 shrink-0 text-ad-sub" /> : null}
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-medium">{hit.label}</span>
                          {hit.hint ? <span className="ml-2 text-ad-sub">{hit.hint}</span> : null}
                        </span>
                        {i === current ? <CornerDownLeft aria-hidden className="size-4 shrink-0 text-ad-sub" /> : null}
                      </div>
                    );
                  })}
                </div>
              ))}
              {!flat.length && !waiting ? <p className="px-3 py-8 text-center text-ad-sub">Nothing found for “{q}”. Try an order number, a product name or an email address.</p> : null}
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
