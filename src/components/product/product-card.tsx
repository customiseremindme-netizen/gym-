"use client";

import Link from "next/link";
import { useState } from "react";
import { Star } from "lucide-react";
import { discountPercent, formatINR } from "@/lib/money";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { cn } from "@/lib/utils";
import { useCart } from "@/components/cart/cart-context";
import { Stepper } from "@/components/cart/stepper";
import { SaveButton } from "@/components/layout/wishlist";
import { Button } from "@/components/ui/button";
import { Pattern, toneVars } from "@/components/ui/plot";
import { Price, unitPrice } from "@/components/ui/price";
import { ProductPicture } from "@/components/ui/product-picture";
import type { CardItem } from "./card-item";

const MAX_PER_PACK = 99;

export function ProductCard({ item, priority, showUnitPrice = true, headingLevel: Heading = "h3" }: { item: CardItem; priority?: boolean; showUnitPrice?: boolean; headingLevel?: "h2" | "h3" }) {
  const { quantityOf, change } = useCart();
  const firstInStock = Math.max(0, item.variants.findIndex((v) => v.available > 0));
  const [picked, setPicked] = useState(firstInStock);
  const pack = item.variants[picked] ?? item.variants[0]!;
  const quantity = quantityOf(pack.id);
  const soldOut = pack.available <= 0;
  const off = discountPercent(pack.mrpPaise, pack.pricePaise);
  const href = picked === firstInStock ? `/products/${item.slug}` : `/products/${item.slug}?size=${encodeURIComponent(pack.title)}`;
  const perUnit = showUnitPrice ? unitPrice(pack.pricePaise, pack.amount, pack.unit) : null;
  const label = `${item.title}, ${pack.title}`;

  return (
    <article className="group/card @container flex h-full flex-col" style={toneVars(item.tone)}>
      <div className="box relative isolate aspect-square overflow-hidden bg-(--tint)">
        {/* Under the pointer the plain ground becomes the crop's own field. */}
        <span aria-hidden className="absolute inset-0 -z-10 bg-(--bg) opacity-0 transition-opacity duration-300 group-hover/card:opacity-100">
          <Pattern tone={item.tone} name={item.pattern} />
        </span>
        <Link href={href} tabIndex={-1} aria-hidden className="absolute inset-0">
          <ProductPicture
            image={item.image ? { ...item.image, alt: "" } : null}
            title={item.title}
            sizes={PHOTO_SHOWN.card}
            priority={priority}
            className={cn("transition-transform duration-500 group-hover/card:scale-[1.04]", soldOut && "opacity-55 grayscale")}
          />
        </Link>
        <div className="pointer-events-none absolute left-0 top-0 flex flex-col items-start gap-1">
          {off >= 5 ? <span className="narrow rounded-br-(--radius-chip) bg-ink px-2 py-0.5 text-sm font-semibold text-on-ink">{off}% off</span> : null}
          {item.perishable ? <span className="narrow rounded-r-(--radius-chip) bg-white px-2 py-0.5 text-sm font-semibold text-(--deep)">Fresh</span> : null}
        </div>
        <SaveButton productId={item.id} title={item.title} className="control absolute right-1.5 top-1.5 size-10 bg-white/85 hover:bg-white" />
      </div>

      <div className="flex flex-1 flex-col pt-3">
        <Heading className="narrow text-[1.05rem] font-semibold leading-tight text-ink">
          <Link href={href} className="line-clamp-2 hover:underline">
            {item.title}
          </Link>
        </Heading>
        {item.rating ? (
          <p className="mt-1 flex items-center gap-1 text-sm text-muted">
            <Star aria-hidden className="size-3.5 fill-[#d98b00] text-[#d98b00]" />
            <span className="font-semibold text-ink">{item.rating.average}</span> ({item.rating.count})<span className="sr-only"> reviews</span>
          </p>
        ) : null}
        <div className="mt-1 flex min-h-8 flex-wrap items-center gap-x-2 text-sm text-muted">
          {item.variants.length > 1 ? (
            <span className="relative inline-flex">
              <select
                aria-label={`Pack size of ${item.title}`}
                value={picked}
                onChange={(e) => setPicked(Number(e.target.value))}
                className="chip narrow h-8 max-w-36 appearance-none truncate border border-line bg-white bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2214%22%20height=%2214%22%20fill=%22none%22%20stroke=%22%2314241b%22%20stroke-width=%222%22%3E%3Cpath%20d=%22m3.5%205.2%203.5%203.5%203.5-3.5%22/%3E%3C/svg%3E')] bg-[right_0.4rem_center] bg-no-repeat pl-2 pr-6 text-[0.95rem] font-medium text-ink hover:border-ink"
              >
                {item.variants.map((v, i) => (
                  <option key={v.id} value={i}>
                    {i === picked ? v.title : `${v.title}, ${formatINR(v.pricePaise)}`}
                    {v.available <= 0 ? " (sold out)" : ""}
                  </option>
                ))}
              </select>
            </span>
          ) : (
            <span className="text-[0.95rem] text-body">{pack.title}</span>
          )}
          {perUnit ? <span className="hidden text-xs @[11rem]:inline">{perUnit}</span> : null}
        </div>
        <div className="mt-auto flex flex-col gap-2 pt-2.5 @[13.5rem]:flex-row @[13.5rem]:items-center @[13.5rem]:justify-between">
          <Price paise={pack.pricePaise} mrpPaise={pack.mrpPaise} />
          {quantity > 0 ? (
            <Stepper quantity={quantity} max={Math.min(MAX_PER_PACK, pack.available)} onChange={(q) => change(pack.id, q)} label={label} className="@[13.5rem]:w-28" />
          ) : soldOut ? (
            <Link href={`/products/${item.slug}?size=${encodeURIComponent(pack.title)}#tell-me`} className="control narrow inline-flex h-10 items-center justify-center border border-line px-3 text-[0.95rem] font-semibold text-muted hover:border-ink hover:text-ink">
              Sold out
            </Link>
          ) : (
            <Button variant="outline" onClick={() => change(pack.id, 1)} aria-label={`Add ${label} to basket`} className="h-10 @[13.5rem]:w-28 hover:border-accent hover:bg-accent hover:text-on-accent">
              Add
            </Button>
          )}
        </div>
        {pack.low && !soldOut ? <p className="mt-1.5 text-sm font-medium text-warn">Only {pack.available} left</p> : null}
      </div>
    </article>
  );
}
