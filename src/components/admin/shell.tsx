"use client";

import { Bell, ChevronRight, ExternalLink, LogOut, Menu as MenuIcon, Settings, UserRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { signOutAction } from "@/app/actions/auth";
import type { AdminAlerts } from "@/lib/admin/alerts";
import { ADMIN_NAV, SETTINGS_NAV } from "@/lib/admin/nav";
import { cn } from "@/lib/utils";
import { NAV_ICONS } from "./icons";
import { AdminSearch } from "./search";
import { Popover } from "./ui/popover";

type Me = { name: string; email: string; role: string };

const inside = (path: string, href: string) => path === href || (href !== "/admin" && path.startsWith(`${href}/`));

function NavList({ perms, orders, onGo }: { perms: ReadonlySet<string>; orders: number; onGo?: () => void }) {
  const path = usePathname();
  const settingsHref = SETTINGS_NAV.find((s) => perms.has(s.permission))?.href;
  return (
    <div className="flex min-h-full flex-col p-2.5">
      <ul className="grid gap-0.5">
        {ADMIN_NAV.filter((n) => perms.has(n.permission)).map((n) => {
          const Icon = NAV_ICONS[n.icon];
          const open = inside(path, n.href);
          const children = (n.children ?? []).filter((c) => perms.has(c.permission ?? n.permission));
          const child = children.find((c) => inside(path, c.href));
          const on = open && !child;
          return (
            <li key={n.href}>
              <Link
                href={n.href}
                onClick={onGo}
                aria-current={on ? "page" : undefined}
                className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 font-[550] md:py-1.5", on ? "bg-[#fafafa] font-semibold" : "hover:bg-[#f7f7f7]")}
              >
                <Icon aria-hidden className={cn("size-4", open ? "text-ad-text" : "text-[#4a4a4a]")} strokeWidth={open ? 2.3 : 1.9} />
                <span className="flex-1">{n.label}</span>
                {n.badge === "orders" && orders ? <span className="rounded-lg bg-black/[0.08] px-2 text-xs/5 tabular-nums">{orders}</span> : null}
              </Link>
              {open && children.length ? (
                <ul className="my-0.5 ml-[1.1rem] border-l border-[#c4c4c4] pl-[0.85rem]">
                  {children.map((c) => (
                    <li key={c.href}>
                      <Link
                        href={c.href}
                        onClick={onGo}
                        aria-current={c === child ? "page" : undefined}
                        className={cn("block rounded-lg px-2.5 py-2 md:py-1", c === child ? "bg-[#fafafa] font-semibold" : "text-[#4a4a4a] hover:bg-[#f7f7f7]")}
                      >
                        {c.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      {settingsHref ? (
        <Link
          href={settingsHref}
          onClick={onGo}
          aria-current={inside(path, "/admin/settings") ? "page" : undefined}
          className={cn("mt-auto flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 font-[550] md:py-1.5", inside(path, "/admin/settings") ? "bg-[#fafafa] font-semibold" : "hover:bg-[#f7f7f7]")}
        >
          <Settings aria-hidden className="size-4 text-[#4a4a4a]" />
          Settings
        </Link>
      ) : null}
    </div>
  );
}

const DOTS = { bad: "bg-ad-danger", wait: "bg-[#d69e00]", plain: "bg-[#8a8a8a]" } as const;

/** Top bar, menu and page area around every admin page. */
export function AdminShell({ store, live, me, perms, alerts: first, children }: { store: string; live: boolean; me: Me; perms: string[]; alerts: AdminAlerts; children: ReactNode }) {
  const can = new Set(perms);
  const path = usePathname();
  const [fresh, setFresh] = useState<AdminAlerts | null>(null);
  const [menu, setMenu] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const [seen, setSeen] = useState(first);
  // The server sent newer numbers with this page: they win over the last check.
  if (seen !== first) {
    setSeen(first);
    setFresh(null);
  }
  const alerts = fresh ?? first;
  const urgent = alerts.items.filter((a) => a.tone !== "plain").length;

  // New orders show up by themselves: ask again every minute while the page is being looked at.
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const answer = await fetch("/api/admin/alerts");
        if (answer.ok) setFresh((await answer.json()) as AdminAlerts);
      } catch {
        // Offline for a moment: the next check will do.
      }
    };
    const timer = setInterval(check, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const el = drawer.current;
    if (!el) return;
    if (menu && !el.open) el.showModal();
    if (!menu && el.open) el.close();
  }, [menu]);

  const initials = me.name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  return (
    <>
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 h-14 bg-ad-bar text-white print:hidden">
        <div className="flex h-full items-center gap-2 px-2 sm:px-3">
          <div className="flex items-center gap-1 lg:w-57">
            <button type="button" onClick={() => setMenu(true)} aria-label="Open menu" className="grid size-10 place-items-center rounded-lg hover:bg-white/10 lg:hidden">
              <MenuIcon aria-hidden className="size-5" />
            </button>
            <Link href="/admin" className="flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 font-semibold">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-md bg-[#7fd1a0] text-xs font-bold text-[#0d2e1c]">
                {store.slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate max-sm:sr-only">{store}</span>
            </Link>
          </div>
          <div className="flex min-w-0 flex-1 justify-end sm:justify-center">
            <AdminSearch perms={perms} />
          </div>
          <div className="flex items-center gap-0.5 lg:w-57 lg:justify-end">
            <a href="/" target="_blank" rel="noreferrer" className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 font-medium text-[#e3e3e3] hover:bg-white/10 md:h-8" title="Open the website in a new tab">
              <ExternalLink aria-hidden className="size-4" />
              <span className="max-md:sr-only">View store</span>
            </a>
            <Popover
              className="w-[22rem]"
              trigger={(props) => (
                <button
                  type="button"
                  {...props}
                  aria-label={alerts.items.length ? `Notifications: ${alerts.items.length}` : "Notifications: none"}
                  className="relative grid size-9 place-items-center rounded-lg text-[#e3e3e3] hover:bg-white/10 md:size-8"
                >
                  <Bell aria-hidden className="size-4.5" />
                  {urgent ? <span aria-hidden className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#e8463a] px-1 text-[0.625rem] font-bold text-white">{urgent}</span> : null}
                </button>
              )}
            >
              {(close) => (
                <div>
                  <p className="px-2 pb-1.5 pt-1 font-semibold">Waiting for you</p>
                  {alerts.items.length ? (
                    <ul>
                      {alerts.items.map((a) => (
                        <li key={a.id}>
                          <Link href={a.href} onClick={close} className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-black/5">
                            <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOTS[a.tone])} />
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium">{a.text}</span>
                              <span className="block text-ad-sub">{a.hint}</span>
                            </span>
                            <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0 text-ad-sub" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-2 pb-3 pt-1 text-ad-sub">All caught up. New orders, returns and messages show here.</p>
                  )}
                </div>
              )}
            </Popover>
            <Popover
              className="w-60"
              trigger={(props) => (
                <button type="button" {...props} aria-label={`Your account: ${me.name}`} className="grid size-9 place-items-center rounded-lg hover:bg-white/10">
                  <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-[#f2c94c] text-[0.6875rem] font-bold text-[#3b2c00]">
                    {initials}
                  </span>
                </button>
              )}
            >
              {(close) => (
                <>
                  <div className="px-2 pb-2 pt-1">
                    <p className="truncate font-semibold">{me.name}</p>
                    <p className="truncate text-ad-sub">{me.email}</p>
                    <p className="text-ad-sub">{me.role}</p>
                  </div>
                  <div className="border-t border-ad-line pt-1.5">
                    <Link href="/account/security" onClick={close} className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-black/5 md:py-1.5">
                      <UserRound aria-hidden className="size-4" />
                      Account and password
                    </Link>
                    <form action={signOutAction}>
                      <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-black/5 md:py-1.5">
                        <LogOut aria-hidden className="size-4" />
                        Sign out
                      </button>
                    </form>
                  </div>
                </>
              )}
            </Popover>
          </div>
        </div>
        <div id="admin-save-slot" className="contents" />
      </header>

      <div className="flex">
        <nav aria-label="Admin" className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-60 shrink-0 overflow-y-auto rounded-tl-xl bg-ad-nav lg:block print:hidden">
          <NavList perms={can} orders={alerts.orders} />
        </nav>
        <main id="admin-main" tabIndex={-1} className="min-h-[calc(100dvh-3.5rem)] min-w-0 flex-1 bg-ad-page outline-none max-lg:rounded-t-xl lg:rounded-tr-xl print:bg-white">
          {!live && path !== "/admin" ? (
            <p className="mx-3 mt-3 rounded-lg bg-ad-info px-3 py-2 text-ad-info-ink sm:mx-5">
              Your store isn&apos;t open yet: visitors see a note, and search engines stay away.{" "}
              <Link href="/admin" className="font-semibold underline underline-offset-2">
                Finish the setup guide
              </Link>
            </p>
          ) : null}
          {children}
        </main>
      </div>

      <dialog
        ref={drawer}
        aria-label="Menu"
        onClose={() => setMenu(false)}
        onMouseDown={(e) => {
          if (e.target === drawer.current) setMenu(false);
        }}
        className="fixed inset-0 mr-auto h-dvh w-72 max-w-[85vw] overflow-y-auto bg-ad-nav p-0 text-ad-text open:animate-sheet-left"
      >
        {menu ? (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between bg-ad-bar py-2 pl-4 pr-2 text-white">
              <span className="truncate font-semibold">{store}</span>
              <button type="button" onClick={() => setMenu(false)} aria-label="Close menu" className="grid size-10 place-items-center rounded-lg hover:bg-white/10">
                <X aria-hidden className="size-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <NavList perms={can} orders={alerts.orders} onGo={() => setMenu(false)} />
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
