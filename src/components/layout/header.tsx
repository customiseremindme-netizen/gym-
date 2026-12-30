import Link from "next/link";
import { Heart, UserRound } from "lucide-react";
import type { PublicSettings } from "@/lib/settings";
import type { CategoryNode } from "@/lib/data/catalog";
import { cn } from "@/lib/utils";
import { BasketButton } from "./basket-button";
import { BrandMark } from "./brand-mark";
import { DeliverTo } from "./deliver-to";
import { CategoryMenu, MobileMenu, type MenuCategory } from "./menu";
import { SearchBox } from "./search-box";

/** Offers and news along the top. All of them are always there: nothing slides away while it is being read. */
export function Announcements({ messages }: { messages: { text: string; href: string }[] }) {
  if (!messages.length) return null;
  return (
    <div role="region" aria-label="Announcements" className="no-print bg-ink text-on-ink">
      <ul className="no-bar wrap-site flex snap-x snap-mandatory scroll-px-4 gap-x-8 overflow-x-auto py-2 text-sm lg:justify-center">
        {messages.map((m, i) => (
          <li key={i} className={cn("shrink-0 snap-start font-medium", messages.length === 1 && "mx-auto")}>
            {m.href ? (
              <Link href={m.href} className="underline decoration-accent decoration-2 underline-offset-4 hover:decoration-on-ink">
                {m.text}
              </Link>
            ) : (
              m.text
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Header({ settings, categories, pincode, signedIn }: { settings: PublicSettings; categories: CategoryNode[]; pincode: string | null; signedIn: boolean }) {
  const menu: MenuCategory[] = categories.filter((c) => c.showInMenu).map((c) => ({ name: c.name, slug: c.slug, tone: c.tone, pattern: c.pattern, children: c.children.filter((s) => s.showInMenu).map((s) => ({ name: s.name, slug: s.slug })) }));
  const links = settings.navigation.header;
  return (
    <>
      <header className="no-print sticky top-0 z-40 border-b border-line bg-white">
        <div className="wrap-site flex h-15 items-center gap-3 lg:h-19 lg:gap-6">
          <Link href="/" aria-label={`${settings.store.name}, home`} className="min-w-0 shrink">
            <BrandMark settings={settings} />
          </Link>
          <DeliverTo pincode={pincode} className="ml-auto shrink-0 lg:ml-0" />
          <SearchBox className="hidden flex-1 lg:block" placeholder="Search for ragi, ghee, soap…" popular={menu.slice(0, 6).map((c) => ({ label: c.name, href: `/categories/${c.slug}`, tone: c.tone }))} />
          <nav aria-label="You" className="flex items-center gap-1">
            <Link href="/account" className="control hidden h-11 items-center gap-2 px-3 font-semibold text-ink hover:bg-wash lg:flex">
              <UserRound aria-hidden className="size-5" strokeWidth={1.9} /> {signedIn ? "Account" : "Sign in"}
            </Link>
            <Link href="/wishlist" aria-label="Saved products" className="control hidden size-11 place-items-center text-ink hover:bg-wash lg:grid">
              <Heart aria-hidden className="size-5" strokeWidth={1.9} />
            </Link>
          </nav>
          <div className="hidden lg:block">
            <BasketButton />
          </div>
        </div>
        <div className="wrap-site pb-3 lg:hidden">
          <SearchBox placeholder="Search for ragi, ghee, soap…" popular={menu.slice(0, 6).map((c) => ({ label: c.name, href: `/categories/${c.slug}`, tone: c.tone }))} />
        </div>
        <div className="hidden border-t border-line lg:block">
          <div className="wrap-site flex items-center gap-7">
            <CategoryMenu categories={menu} />
            {/* As many departments as fit on one line; the rest are under "All categories". */}
            <nav aria-label="Departments" className="h-11 flex-1 overflow-hidden">
              <ul className="narrow flex flex-wrap gap-x-6">
                {menu.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/categories/${c.slug}`} className="flex h-11 items-center whitespace-nowrap text-body hover:text-ink hover:underline">
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-label="Pages">
              <ul className="narrow flex gap-6">
                {links.map((l) => (
                  <li key={l.href + l.label}>
                    <Link href={l.href} className="flex h-11 items-center whitespace-nowrap font-semibold text-ink hover:text-leaf hover:underline">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>
      </header>
      <MobileMenu categories={menu} links={links} />
    </>
  );
}
