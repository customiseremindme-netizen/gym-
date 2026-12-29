"use client";

import Link from "next/link";
import { ChevronDown, Heart, House, LayoutGrid, ShoppingBasket, UserRound } from "lucide-react";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ToneName } from "@/lib/design/tones";
import { cn } from "@/lib/utils";
import { Pattern, toneVars } from "@/components/ui/plot";
import { Sheet } from "@/components/ui/sheet";
import { useCart } from "@/components/cart/cart-context";
import { useOpenBasket } from "./basket-button";

export type MenuCategory = { name: string; slug: string; tone: ToneName; pattern: string; children: { name: string; slug: string }[] };
export type MenuLink = { label: string; href: string };

/** Open or closed, and closed again as soon as the visitor is on another page. */
function useOpenOnThisPage(): [boolean, (open: boolean) => void] {
  const path = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const setOpen = useCallback((open: boolean) => setOpenOn(open ? path : null), [path]);
  return [openOn === path, setOpen];
}

const MenuContext = createContext<{ open: boolean; setOpen: (open: boolean) => void }>({ open: false, setOpen: () => {} });

export function MenuProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useOpenOnThisPage();
  const value = useMemo(() => ({ open, setOpen }), [open, setOpen]);
  return <MenuContext.Provider value={value}>{children}</MenuContext.Provider>;
}

/** Desktop: every department with its shelves, opened from "All categories". */
export function CategoryMenu({ categories }: { categories: MenuCategory[] }) {
  const [open, setOpen] = useOpenOnThisPage();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, setOpen]);
  return (
    <div ref={box}>
      <button type="button" aria-expanded={open} aria-controls="all-categories" onClick={() => setOpen(!open)} className={cn("flex h-11 items-center gap-2 pr-4 font-semibold text-ink", open && "text-leaf")}>
        <LayoutGrid aria-hidden className="size-5" strokeWidth={1.9} /> All categories <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div id="all-categories" className="absolute inset-x-0 top-full z-40 max-h-[calc(100dvh-10rem)] overflow-y-auto border-t border-line bg-white shadow-pop">
          <ul className="wrap-site grid grid-cols-3 gap-x-8 gap-y-7 py-8 xl:grid-cols-4">
            {categories.map((c) => (
              <li key={c.slug} className="flex gap-4">
                <span aria-hidden className="box relative mt-0.5 size-12 shrink-0 overflow-hidden bg-(--bg)" style={toneVars(c.tone)}>
                  <Pattern tone={c.tone} name={c.pattern} scale={0.7} />
                </span>
                <div className="min-w-0">
                  <Link href={`/categories/${c.slug}`} className="display-md text-lg text-ink hover:text-leaf hover:underline">
                    {c.name}
                  </Link>
                  {c.children.length ? (
                    <ul className="mt-1 flex flex-wrap gap-x-3 text-[0.95rem] text-muted">
                      {c.children.map((s) => (
                        <li key={s.slug}>
                          <Link href={`/categories/${s.slug}`} className="block py-0.5 hover:text-ink hover:underline">
                            {s.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Phone: departments, pages and account in one panel. */
export function MobileMenu({ categories, links }: { categories: MenuCategory[]; links: MenuLink[] }) {
  const { open, setOpen } = useContext(MenuContext);
  const close = () => setOpen(false);
  return (
    <Sheet open={open} onClose={close} side="left" title="Categories">
      <ul>
        {categories.map((c) => (
          <li key={c.slug} className="border-b border-line">
            <details className="group">
              <summary className="flex min-h-15 items-center gap-3.5 px-5 py-2">
                <span aria-hidden className="box relative size-10 shrink-0 overflow-hidden bg-(--bg)" style={toneVars(c.tone)}>
                  <Pattern tone={c.tone} name={c.pattern} scale={0.6} />
                </span>
                <span className="flex-1 text-lg font-semibold text-ink">{c.name}</span>
                <ChevronDown aria-hidden className="size-5 text-muted transition-transform group-open:rotate-180" />
              </summary>
              <ul className="pb-3 pl-[4.75rem] pr-5">
                {[{ name: `All ${c.name.toLowerCase()}`, slug: c.slug }, ...c.children].map((s) => (
                  <li key={s.slug}>
                    <Link href={`/categories/${s.slug}`} onClick={close} className="block py-2 text-body hover:underline">
                      {s.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      <ul className="px-5 py-4">
        {[{ label: "All products", href: "/shop" }, ...links].map((l) => (
          <li key={l.href}>
            <Link href={l.href} onClick={close} className="block py-2.5 text-lg font-semibold text-ink hover:underline">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** Phone: the five places people go to most, always under the thumb. */
export function TabBar() {
  const path = usePathname();
  const { count, loaded } = useCart();
  const { open, setOpen } = useContext(MenuContext);
  const basket = useOpenBasket();
  // Nothing should pull a customer away from paying.
  if (path === "/checkout") return null;
  const item = (on: boolean) => cn("relative flex h-full flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold", on ? "text-ink" : "text-muted");
  const mark = (on: boolean) => (on ? <span aria-hidden className="absolute inset-x-4 top-0 h-[3px] bg-accent" /> : null);
  const at = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="flex h-15">
        <Link href="/" className={item(at("/"))} aria-current={at("/") ? "page" : undefined}>
          {mark(at("/"))}
          <House aria-hidden className="size-6" strokeWidth={1.8} /> Home
        </Link>
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} className={item(at("/categories") || open)}>
          {mark(at("/categories") || open)}
          <LayoutGrid aria-hidden className="size-6" strokeWidth={1.8} /> Categories
        </button>
        <button type="button" onClick={basket} className={item(at("/cart"))}>
          {mark(at("/cart"))}
          <span className="relative">
            <ShoppingBasket aria-hidden className="size-6" strokeWidth={1.8} />
            {loaded && count ? (
              <span className="absolute -right-3 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold tabular-nums text-on-accent">
                {count}
                <span className="sr-only"> items</span>
              </span>
            ) : null}
          </span>
          Basket
        </button>
        <Link href="/wishlist" className={item(at("/wishlist"))} aria-current={at("/wishlist") ? "page" : undefined}>
          {mark(at("/wishlist"))}
          <Heart aria-hidden className="size-6" strokeWidth={1.8} /> Saved
        </Link>
        <Link href="/account" className={item(at("/account") || at("/login"))} aria-current={at("/account") ? "page" : undefined}>
          {mark(at("/account") || at("/login"))}
          <UserRound aria-hidden className="size-6" strokeWidth={1.8} /> Account
        </Link>
      </div>
    </nav>
  );
}
