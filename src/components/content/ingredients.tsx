"use client";

import Link from "next/link";
import { useState } from "react";
import { formatINR } from "@/lib/money";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { cn, pluralize } from "@/lib/utils";
import { useCart } from "@/components/cart/cart-context";
import { Button } from "@/components/ui/button";
import { toneVars } from "@/components/ui/plot";
import { ProductPicture } from "@/components/ui/product-picture";
import { useToast } from "@/components/ui/toast";
import type { CardItem } from "@/components/product/card-item";

/** What goes in, with a tick for everything the shop sells and one button to buy the ticked ones. */
export function Ingredients({ items, serves }: { items: { text: string; product: CardItem | null }[]; serves: number }) {
  const { addMany, setOpen } = useCart();
  const toast = useToast();
  const pack = (p: CardItem) => p.variants.find((v) => v.available > 0);
  const sold = [...new Map(items.flatMap((i) => (i.product && pack(i.product) ? [[i.product.id, i.product] as const] : []))).values()];
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(sold.map((p) => p.id)));
  const [busy, setBusy] = useState(false);
  const chosen = sold.filter((p) => ticked.has(p.id));
  const total = chosen.reduce((sum, p) => sum + pack(p)!.pricePaise, 0);
  const add = async () => {
    setBusy(true);
    const answer = await addMany(chosen.map((p) => ({ variantId: pack(p)!.id, quantity: 1 })));
    setBusy(false);
    if (answer.message) toast(answer.message, { tone: answer.ok ? "plain" : "bad" });
    if (answer.ok) setOpen(true);
  };
  return (
    <div>
      <h2 className="display-md text-[1.8rem]">You need</h2>
      <p className="text-muted">For {pluralize(serves, "person", "people")}</p>
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {items.map((item, i) => {
          const p = item.product;
          const v = p ? pack(p) : null;
          if (!p) {
            return (
              <li key={i} className="py-3 text-ink">
                {item.text}
              </li>
            );
          }
          return (
            <li key={i} className="py-3">
              <label className={cn("flex items-center gap-3", !v && "opacity-60")}>
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-leaf"
                  aria-label={`Buy ${p.title}`}
                  disabled={!v}
                  checked={!!v && ticked.has(p.id)}
                  onChange={(e) => {
                    const next = new Set(ticked);
                    if (e.target.checked) next.add(p.id);
                    else next.delete(p.id);
                    setTicked(next);
                  }}
                />
                <span className="box size-12 shrink-0 overflow-hidden bg-(--tint)" style={toneVars(p.tone)}>
                  <ProductPicture image={p.image ? { ...p.image, alt: "" } : null} title={p.title} sizes={PHOTO_SHOWN.thumb} pad="p-1" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ink">{item.text}</span>
                  <span className="block text-sm text-muted">
                    <Link href={`/products/${p.slug}`} className="font-semibold text-leaf underline-offset-4 hover:underline">
                      {p.title}
                    </Link>
                    {v ? `, ${v.title}` : ", sold out"}
                  </span>
                </span>
                {v ? <span className="narrow font-semibold tabular-nums text-ink">{formatINR(v.pricePaise)}</span> : null}
              </label>
            </li>
          );
        })}
      </ul>
      {sold.length ? (
        <Button className="mt-5 w-full" disabled={busy || chosen.length === 0} aria-busy={busy} onClick={add}>
          {chosen.length ? `Add ${pluralize(chosen.length, "item")} for ${formatINR(total)}` : "Tick what you need"}
        </Button>
      ) : null}
    </div>
  );
}
