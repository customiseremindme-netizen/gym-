"use client";

import Link from "next/link";
import { Check, FileText, Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Product, ProductVariant } from "@/lib/data/catalog";
import { formatINR } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";
import { useCart } from "@/components/cart/cart-context";
import { Stepper } from "@/components/cart/stepper";
import { PinForm } from "@/components/layout/deliver-to";
import { SaveButton } from "@/components/layout/wishlist";
import { Button } from "@/components/ui/button";
import { Price, unitPrice } from "@/components/ui/price";
import { useToast } from "@/components/ui/toast";
import { Gallery } from "./gallery";
import { StockAlertForm } from "./stock-alert-form";

type View = Pick<Product, "id" | "slug" | "title" | "optionNames" | "images" | "variants" | "tone" | "pattern" | "isPerishable">;

type Props = {
  product: View;
  startSku: string;
  maxPerItem: number;
  showUnitPrice: boolean;
  showBatch: boolean;
  taxIncluded: boolean;
  pincode: string | null;
  email: string | null;
  /** Name, rating and short text, written by the server. */
  intro: ReactNode;
  /** Offers this product counts for. */
  offers: ReactNode;
  /** Good reasons and small print under the button. */
  points: ReactNode;
};

const imagesFor = (product: View, variantId: string) => {
  const shown = product.images.filter((i) => !i.variantId || i.variantId === variantId);
  const own = shown.filter((i) => i.variantId === variantId);
  const list = [...own, ...shown.filter((i) => i.variantId !== variantId)];
  return list.length ? list : product.images;
};

function stockLine(pack: ProductVariant): { text: string; tone: string } {
  if (pack.backorder) return { text: "Out of stock for now. Order it and we'll send it as soon as it's in.", tone: "text-warn" };
  if (pack.available <= 0) return { text: "Sold out", tone: "text-danger" };
  if (pack.low) return { text: `Only ${pack.available} left`, tone: "text-warn" };
  return { text: "In stock", tone: "text-good" };
}

/** The pack's own label: which batch it is from and how fresh. */
function BatchLabel({ pack }: { pack: ProductVariant }) {
  const batch = pack.batch;
  if (!batch) return null;
  const rows = [
    ["Batch", batch.code],
    ["Packed on", batch.madeOn ? formatDate(batch.madeOn) : null],
    ["Best before", batch.bestBefore ? formatDate(batch.bestBefore) : null],
    ["From", batch.origin],
  ].filter((r): r is [string, string] => !!r[1]);
  return (
    <section aria-label="The batch you'll receive" className="border-2 border-dashed border-line-strong px-4 py-3.5">
      <h2 className="narrow text-lg font-bold">The batch you&apos;ll receive</h2>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="font-semibold tabular-nums text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {batch.reportUrl ? (
        <a href={batch.reportUrl} target="_blank" rel="noopener noreferrer" className="mt-2.5 inline-flex items-center gap-2 font-semibold text-leaf underline underline-offset-4 hover:no-underline">
          <FileText aria-hidden className="size-4" /> Test report for this batch
        </a>
      ) : null}
    </section>
  );
}

export function ProductView({ product, startSku, maxPerItem, showUnitPrice, showBatch, taxIncluded, pincode, email, intro, offers, points }: Props) {
  const { quantityOf, change, setOpen } = useCart();
  const toast = useToast();
  const [sku, setSku] = useState(startSku);
  const [quantity, setQuantity] = useState(1);
  const [barShown, setBarShown] = useState(false);
  const buy = useRef<HTMLDivElement>(null);
  const pack = product.variants.find((v) => v.sku === sku) ?? product.variants[0]!;
  const images = useMemo(() => imagesFor(product, pack.id), [product, pack.id]);
  const inBasket = quantityOf(pack.id);
  const max = Math.min(maxPerItem, pack.available);
  const stock = stockLine(pack);
  const buyable = pack.available > 0;

  // On a phone the button follows along once the real one has scrolled away.
  useEffect(() => {
    const el = buy.current;
    if (!el) return;
    const watch = new IntersectionObserver(([entry]) => setBarShown(!entry!.isIntersecting && entry!.boundingClientRect.top < 0));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const pick = (next: ProductVariant) => {
    setSku(next.sku);
    setQuantity(1);
    const url = new URL(location.href);
    url.searchParams.set("pack", next.sku);
    url.searchParams.delete("size");
    history.replaceState(history.state, "", url);
  };

  const add = () => {
    change(pack.id, Math.min(max, inBasket + quantity), max);
    setQuantity(1);
    setOpen(true);
  };

  const share = async () => {
    const url = `${location.origin}/products/${product.slug}${product.variants.length > 1 ? `?pack=${encodeURIComponent(pack.sku)}` : ""}`;
    try {
      if (navigator.share) await navigator.share({ title: product.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      }
    } catch {
      // The visitor closed the share panel.
    }
  };

  const oneOption = product.optionNames.length <= 1;
  const chooseOption = (index: number, value: string) => {
    const wanted = pack.options.map((o, i) => (i === index ? value : o));
    const exact = product.variants.find((v) => v.options.every((o, i) => o === wanted[i]));
    const near = product.variants.filter((v) => v.options[index] === value);
    pick(exact ?? near.find((v) => v.available > 0) ?? near[0] ?? pack);
  };

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
      <div className="lg:sticky lg:top-36 lg:self-start">
        <Gallery images={images} title={product.title} tone={product.tone} pattern={product.pattern} />
      </div>
      <div className="mt-6 min-w-0 lg:mt-0">
        {intro}

        <div className="mt-6" aria-live="polite">
          <Price paise={pack.pricePaise} mrpPaise={pack.mrpPaise} size="lg" />
          <p className="mt-1.5 text-[0.95rem] text-muted">
            {[showUnitPrice ? unitPrice(pack.pricePaise, pack.amount, pack.unit) : null, taxIncluded ? "all taxes included" : "plus GST"].filter(Boolean).join(", ")}
          </p>
        </div>

        {product.variants.length > 1 ? (
          oneOption ? (
            <fieldset className="mt-6">
              <legend className="mb-2 font-semibold text-ink">{product.optionNames[0] || "Pack size"}</legend>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => {
                  const on = v.id === pack.id;
                  const each = showUnitPrice ? unitPrice(v.pricePaise, v.amount, v.unit) : null;
                  return (
                    <label key={v.id} className={cn("control relative block min-w-28 cursor-pointer border-2 px-3.5 py-2", on ? "border-ink bg-ink text-on-ink" : "border-line-strong hover:border-ink", v.available <= 0 && !on && "text-muted", "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-info")}>
                      <input type="radio" name="pack" value={v.sku} checked={on} onChange={() => pick(v)} className="absolute inset-0 cursor-pointer opacity-0" />
                      <span className="block font-semibold">{v.title}</span>
                      <span className="narrow block text-[0.95rem] tabular-nums">
                        {v.available <= 0 ? "Sold out" : formatINR(v.pricePaise)}
                        {each && v.available > 0 ? <span className={cn("block text-xs", on ? "opacity-85" : "text-muted")}>{each}</span> : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : (
            product.optionNames.map((name, index) => (
              <fieldset key={name} className="mt-6">
                <legend className="mb-2 font-semibold text-ink">{name}</legend>
                <div className="flex flex-wrap gap-2">
                  {[...new Set(product.variants.map((v) => v.options[index]).filter((o): o is string => !!o))].map((value) => {
                    const on = pack.options[index] === value;
                    const possible = product.variants.some((v) => v.available > 0 && v.options.every((o, i) => (i === index ? o === value : o === pack.options[i])));
                    return (
                      <label key={value} className={cn("control relative flex min-h-11 cursor-pointer items-center border-2 px-4 font-semibold", on ? "border-ink bg-ink text-on-ink" : "border-line-strong hover:border-ink", !possible && !on && "border-dashed text-muted", "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-info")}>
                        <input type="radio" name={`option-${index}`} value={value} checked={on} onChange={() => chooseOption(index, value)} className="absolute inset-0 cursor-pointer opacity-0" />
                        {value}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))
          )
        ) : (
          <p className="mt-5 font-semibold text-ink">{pack.title}</p>
        )}

        <p className={cn("mt-5 font-semibold", stock.tone)}>{stock.text}</p>
        <div ref={buy} className="mt-2.5">
          {buyable ? (
            <div className="flex flex-wrap gap-2.5">
              <div className="control flex h-13 items-center border border-line-strong">
                <button type="button" aria-label="One less" disabled={quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))} className="grid h-full w-12 place-items-center text-2xl text-ink hover:bg-wash disabled:opacity-35">
                  −
                </button>
                <output aria-label="Quantity" aria-live="polite" className="narrow w-8 text-center text-xl font-bold tabular-nums text-ink">
                  {quantity}
                </output>
                <button type="button" aria-label="One more" disabled={quantity + inBasket >= max} onClick={() => setQuantity((q) => q + 1)} className="grid h-full w-12 place-items-center text-2xl text-ink hover:bg-wash disabled:opacity-35">
                  +
                </button>
              </div>
              <Button size="lg" className="min-w-52 flex-1" onClick={add} disabled={inBasket >= max}>
                {inBasket >= max ? "All of them are in your basket" : "Add to basket"}
              </Button>
            </div>
          ) : (
            <StockAlertForm key={pack.id} variantId={pack.id} pack={pack.title} email={email} />
          )}
        </div>
        {inBasket > 0 ? (
          <p className="mt-2.5 flex items-center gap-2 text-[0.95rem] font-medium text-good">
            <Check aria-hidden className="size-4" /> {inBasket} in your basket.
            <button type="button" onClick={() => setOpen(true)} className="font-semibold underline underline-offset-4">
              Open basket
            </button>
          </p>
        ) : null}

        <div className="mt-4 flex gap-6 text-[0.95rem] font-semibold">
          <SaveButton productId={product.id} title={product.title} withText className="h-11 hover:underline" />
          <button type="button" onClick={share} className="inline-flex h-11 items-center gap-2 text-ink hover:underline">
            <Share2 aria-hidden className="size-5" strokeWidth={1.9} /> Share
          </button>
        </div>

        <div className="mt-5 space-y-6 border-t border-line pt-6">
          {offers}
          <PinForm pincode={pincode} product={product.slug} compact />
          {showBatch ? <BatchLabel pack={pack} /> : null}
          {points}
        </div>
      </div>

      {buyable && barShown ? (
        <div className="no-print fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-white px-4 py-2.5 lg:hidden">
          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-muted">{pack.title}</p>
              <Price paise={pack.pricePaise} mrpPaise={pack.mrpPaise} />
            </div>
            {inBasket > 0 ? (
              <Stepper quantity={inBasket} max={max} onChange={(q) => change(pack.id, q)} label={`${product.title}, ${pack.title}`} className="w-36" />
            ) : (
              <Button onClick={add} className="w-40">
                Add to basket
              </Button>
            )}
          </div>
        </div>
      ) : null}
      <noscript>
        <p className="mt-4 text-sm">
          To order, please switch on JavaScript or <Link href="/contact">write to us</Link>.
        </p>
      </noscript>
    </div>
  );
}
