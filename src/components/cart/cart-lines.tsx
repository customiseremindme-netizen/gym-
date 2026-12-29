"use client";

import Link from "next/link";
import type { CartLine } from "@/lib/commerce/cart";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { toneVars } from "@/components/ui/plot";
import { ProductPicture } from "@/components/ui/product-picture";
import { useCart } from "./cart-context";
import { Stepper } from "./stepper";

function Line({ line, onNavigate }: { line: CartLine; onNavigate?: () => void }) {
  const { quantityOf, change } = useCart();
  const quantity = quantityOf(line.variantId);
  if (quantity <= 0) return null;
  const href = `/products/${line.productSlug}?pack=${encodeURIComponent(line.sku)}`;
  return (
    <li className="flex gap-4 py-4">
      <Link href={href} onClick={onNavigate} tabIndex={-1} aria-hidden className="box block size-22 shrink-0 overflow-hidden bg-(--tint)" style={toneVars(line.tone)}>
        <ProductPicture image={line.image ? { ...line.image, alt: "" } : null} title={line.title} sizes={PHOTO_SHOWN.thumb} pad="p-1.5" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex gap-3">
          <div className="min-w-0 flex-1">
            <Link href={href} onClick={onNavigate} className="line-clamp-2 font-semibold leading-snug text-ink hover:underline">
              {line.title}
            </Link>
            <p className="text-sm text-muted">{line.variantTitle}</p>
          </div>
          <p className="narrow shrink-0 text-right font-bold tabular-nums text-ink">
            {formatINR(line.unitPricePaise * quantity)}
            {line.mrpPaise > line.unitPricePaise ? <s className="block text-sm font-normal text-muted">{formatINR(line.mrpPaise * quantity)}</s> : null}
          </p>
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 pt-2.5">
          <Stepper size="sm" quantity={quantity} max={line.problem ? Math.max(line.maxQuantity, 0) : line.maxQuantity} onChange={(q) => change(line.variantId, q, q > quantity ? line.maxQuantity : undefined)} label={`${line.title}, ${line.variantTitle}`} />
          {line.problem ? <p className="text-right text-sm font-semibold text-danger">{line.problem}</p> : null}
        </div>
      </div>
    </li>
  );
}

export function CartLines({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const { cart } = useCart();
  return (
    <ul className={cn("divide-y divide-line", className)}>
      {cart.lines.map((line) => (
        <Line key={line.variantId} line={line} onNavigate={onNavigate} />
      ))}
    </ul>
  );
}
