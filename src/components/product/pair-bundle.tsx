"use client";

import Link from "next/link";
import { useState } from "react";
import { formatINR } from "@/lib/money";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { pluralize } from "@/lib/utils";
import { useCart } from "@/components/cart/cart-context";
import { Button } from "@/components/ui/button";
import { toneVars } from "@/components/ui/plot";
import { ProductPicture } from "@/components/ui/product-picture";
import { useToast } from "@/components/ui/toast";
import type { CardItem } from "./card-item";

/** "Cook it with": tick what you need and add it all at once. */
export function PairBundle({ items }: { items: CardItem[] }) {
  const { addMany, quantityOf, setOpen } = useCart();
  const toast = useToast();
  const buyable = items.filter((p) => p.variants.some((v) => v.available > 0));
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(buyable.map((p) => p.id)));
  const [sending, setSending] = useState(false);
  const packOf = (p: CardItem) => p.variants.find((v) => v.available > 0)!;
  const chosen = buyable.filter((p) => ticked.has(p.id));
  const total = chosen.reduce((sum, p) => sum + packOf(p).pricePaise, 0);
  if (buyable.length === 0) return null;

  const add = async () => {
    setSending(true);
    const answer = await addMany(chosen.map((p) => ({ variantId: packOf(p).id, quantity: 1 })));
    setSending(false);
    if (answer.ok) setOpen(true);
    if (answer.message) toast(answer.message, { tone: answer.ok ? "plain" : "bad" });
  };

  return (
    <div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {buyable.map((p) => {
          const pack = packOf(p);
          const on = ticked.has(p.id);
          return (
            <li key={p.id} style={toneVars(p.tone)} className="box flex items-center gap-3 border border-line p-2.5">
              <input
                type="checkbox"
                aria-label={`${p.title}, ${pack.title}`}
                checked={on}
                onChange={() =>
                  setTicked((was) => {
                    const next = new Set(was);
                    if (on) next.delete(p.id);
                    else next.add(p.id);
                    return next;
                  })
                }
                className="size-5 shrink-0 accent-leaf"
              />
              <Link href={`/products/${p.slug}`} tabIndex={-1} aria-hidden className="box block size-16 shrink-0 overflow-hidden bg-(--tint)">
                <ProductPicture image={p.image ? { ...p.image, alt: "" } : null} title={p.title} sizes={PHOTO_SHOWN.thumb} pad="p-1" />
              </Link>
              <div className="min-w-0">
                <Link href={`/products/${p.slug}`} className="narrow line-clamp-2 font-semibold leading-tight text-ink hover:underline">
                  {p.title}
                </Link>
                <p className="text-sm text-muted">
                  {pack.title}, <span className="font-semibold tabular-nums text-ink">{formatINR(pack.pricePaise)}</span>
                  {quantityOf(pack.id) ? " (in your basket)" : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <Button className="mt-4" disabled={chosen.length === 0 || sending} aria-busy={sending} onClick={add}>
        {chosen.length ? `Add ${pluralize(chosen.length, "item")} for ${formatINR(total)}` : "Tick what you need"}
      </Button>
    </div>
  );
}
