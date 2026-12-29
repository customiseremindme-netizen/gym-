"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { signOutAction } from "@/app/actions/auth";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/account", label: "Overview" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/addresses", label: "Addresses" },
  { href: "/account/profile", label: "My details" },
  { href: "/account/security", label: "Security" },
];

export function AccountNav({ staff }: { staff: boolean }) {
  const path = usePathname();
  const row = useRef<HTMLElement>(null);
  // On phones the row scrolls: keep the open page's tab in view.
  useEffect(() => {
    const nav = row.current;
    const tab = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (nav && tab) nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
  }, [path]);
  return (
    <nav ref={row} aria-label="Account" className="no-bar mt-6 flex items-center gap-6 overflow-x-auto border-b border-line lg:gap-8">
      {LINKS.map((l) => {
        const here = l.href === "/account" ? path === l.href : path.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} aria-current={here ? "page" : undefined} className={cn("narrow -mb-px flex min-h-12 shrink-0 items-center border-b-3 text-lg font-semibold", here ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink")}>
            {l.label}
          </Link>
        );
      })}
      {staff ? (
        <Link href="/admin" className="narrow flex min-h-12 shrink-0 items-center text-lg font-semibold text-leaf hover:underline">
          Admin
        </Link>
      ) : null}
      <form action={signOutAction} className="shrink-0 lg:ml-auto">
        <button className="narrow flex min-h-12 items-center text-lg font-semibold text-muted hover:text-ink">Sign out</button>
      </form>
    </nav>
  );
}
