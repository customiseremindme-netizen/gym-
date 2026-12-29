"use client";

import { useEffect, useState } from "react";
import { Rail } from "@/components/ui/rail";
import { SectionHeading } from "@/components/ui/section-heading";
import type { CardItem } from "./card-item";
import { ProductCard } from "./product-card";

const KEY = "shop:seen";

/** Products this visitor looked at before. Remembered on their own device only. */
export function RecentlyViewed({ slug, showUnitPrice }: { slug: string; showUnitPrice: boolean }) {
  const [items, setItems] = useState<CardItem[]>([]);
  useEffect(() => {
    let seen: string[] = [];
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
      seen = Array.isArray(raw) ? raw.filter((s): s is string => typeof s === "string") : [];
      localStorage.setItem(KEY, JSON.stringify([slug, ...seen.filter((s) => s !== slug)].slice(0, 13)));
    } catch {
      return;
    }
    const others = seen.filter((s) => s !== slug).slice(0, 12);
    if (others.length < 2) return;
    const stop = new AbortController();
    fetch(`/api/products?slugs=${others.join(",")}`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((data: { items: CardItem[] }) => setItems(data.items))
      .catch(() => {});
    return () => stop.abort();
  }, [slug]);
  if (items.length < 2) return null;
  return (
    <div className="wrap-site mt-16 lg:mt-20">
      <Rail label="Seen recently" heading={<SectionHeading>Seen recently</SectionHeading>}>
        {items.map((p) => (
          <li key={p.id} className="w-[43vw] max-w-56 shrink-0 snap-start sm:w-52 lg:w-60 lg:max-w-none">
            <ProductCard item={p} showUnitPrice={showUnitPrice} />
          </li>
        ))}
      </Rail>
    </div>
  );
}
