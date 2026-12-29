"use client";

import { useId, useRef, useState } from "react";
import type { ToneName } from "@/lib/design/tones";
import { cn } from "@/lib/utils";
import type { CardItem } from "@/components/product/card-item";
import { ProductCard } from "@/components/product/product-card";
import { toneVars } from "@/components/ui/plot";
import { MoreLink } from "@/components/ui/section-heading";

export type Shelf = { id: string; name: string; slug: string; tone: ToneName; items: CardItem[] };

/** Departments as tabs, each with its products. */
export function Shelves({ shelves, showUnitPrice }: { shelves: Shelf[]; showUnitPrice: boolean }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const shelf = shelves[active]!;
  return (
    <>
      <div role="tablist" aria-label="Departments" className="no-bar -mx-4 mb-6 flex gap-1.5 overflow-x-auto px-4 sm:-mx-6 sm:px-6 xl:mx-0 xl:px-0">
        {shelves.map((s, i) => (
          <button
            key={s.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${i}`}
            aria-selected={i === active}
            aria-controls={`${base}-panel`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const next = (i + step + shelves.length) % shelves.length;
              setActive(next);
              tabs.current[next]?.focus();
            }}
            style={toneVars(s.tone)}
            className={cn("control narrow h-12 shrink-0 whitespace-nowrap border-b-4 border-(--bg) px-4 text-[1.05rem] font-semibold transition-colors", i === active ? "bg-(--bg) text-(--on)" : "bg-(--tint) text-(--deep) hover:bg-(--bg) hover:text-(--on)")}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${active}`} tabIndex={0}>
        <ul key={shelf.id} className="grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4">
          {shelf.items.map((p) => (
            <li key={p.id}>
              <ProductCard item={p} showUnitPrice={showUnitPrice} />
            </li>
          ))}
        </ul>
        <div className="mt-6 text-center">
          <MoreLink href={`/categories/${shelf.slug}`}>All {shelf.name.toLowerCase()}</MoreLink>
        </div>
      </div>
    </>
  );
}
