"use client";

import Link from "next/link";
import { useWishlist } from "@/components/layout/wishlist";
import { LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import type { CardItem } from "./card-item";
import { ProductCard } from "./product-card";

/** The saved list. Things taken off it leave at once. */
export function SavedProducts({ items, signedIn, showUnitPrice }: { items: CardItem[]; signedIn: boolean; showUnitPrice: boolean }) {
  const { ids } = useWishlist();
  const shown = items.filter((p) => ids.has(p.id));
  return (
    <div className="wrap-site pt-8 lg:pt-12">
      <h1 className="display text-[2.6rem] sm:text-6xl">Saved for later</h1>
      {shown.length ? (
        <>
          {signedIn ? null : (
            <p className="mt-4 text-muted">
              Saved on this device only.{" "}
              <Link href="/login?next=/wishlist" className="font-semibold text-leaf underline underline-offset-4">
                Sign in
              </Link>{" "}
              to see them everywhere.
            </p>
          )}
          <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
            {shown.map((p) => (
              <li key={p.id}>
                <ProductCard item={p} showUnitPrice={showUnitPrice} headingLevel="h2" />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Empty title="Nothing saved yet" text="Tap the heart on a product to keep it here.">
          <LinkButton href="/shop">Look around</LinkButton>
        </Empty>
      )}
    </div>
  );
}
