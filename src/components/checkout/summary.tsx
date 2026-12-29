"use client";

import type { QuoteSummary } from "@/app/actions/checkout";
import type { CartLine } from "@/lib/commerce/cart";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useCart } from "@/components/cart/cart-context";
import { toneVars } from "@/components/ui/plot";
import { ProductPicture } from "@/components/ui/product-picture";

function Line({ line }: { line: CartLine }) {
  const { change } = useCart();
  return (
    <li className="flex gap-3 py-3">
      <span className="box relative block size-15 shrink-0 bg-(--tint)" style={toneVars(line.tone)}>
        <ProductPicture image={line.image ? { ...line.image, alt: "" } : null} title={line.title} sizes={PHOTO_SHOWN.thumb} pad="p-1" />
        <span className="chip absolute -right-1.5 -top-1.5 grid h-5.5 min-w-5.5 place-items-center bg-ink px-1 text-xs font-semibold tabular-nums text-on-ink">
          <span className="sr-only">Quantity </span>
          {line.quantity}
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-semibold leading-snug text-ink">{line.title}</p>
        <p className="text-sm text-muted">{line.variantTitle}</p>
        {line.problem ? (
          <p className="mt-0.5 text-sm font-semibold text-danger">
            {line.problem}.{" "}
            <button type="button" onClick={() => change(line.variantId, line.maxQuantity)} className="underline underline-offset-2">
              {line.maxQuantity > 0 ? `Make it ${line.maxQuantity}` : "Take it out"}
            </button>
          </p>
        ) : null}
      </div>
      <p className="narrow font-semibold tabular-nums text-ink">{formatINR(line.lineTotalPaise)}</p>
    </li>
  );
}

export function SummaryLines({ className }: { className?: string }) {
  const { cart } = useCart();
  return (
    <ul className={cn("divide-y divide-line", className)}>
      {cart.lines.map((line) => (
        <Line key={line.variantId} line={line} />
      ))}
    </ul>
  );
}

const Row = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
  <div className={cn("flex justify-between gap-4", tone)}>
    <dt>{label}</dt>
    <dd className="text-right tabular-nums">{value}</dd>
  </div>
);

/** What it all adds up to. `quote` is always worked out by the shop. */
export function SummaryTotals({ quote, busy, cod }: { quote: QuoteSummary | null; busy: boolean; cod: boolean }) {
  if (!quote) {
    return (
      <div aria-hidden className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-5" />
        ))}
      </div>
    );
  }
  const { shipping } = quote;
  const saved = quote.mrpTotalPaise - quote.subtotalPaise + quote.discountPaise;
  return (
    <dl className={cn("space-y-1.5 text-[0.95rem] transition-opacity", busy && "opacity-50")} aria-busy={busy}>
      <Row label="Items" value={formatINR(quote.subtotalPaise)} />
      {quote.discounts
        .filter((d) => d.amountPaise > 0)
        .map((d) => (
          <Row key={d.id} label={d.title} value={`−${formatINR(d.amountPaise)}`} tone="text-good" />
        ))}
      <Row
        label="Delivery"
        value={shipping.status === "ok" ? (shipping.isFree ? "Free" : formatINR(shipping.paise)) : shipping.status === "pending_address" ? "Enter a PIN code" : "Not available"}
        tone={shipping.status === "ok" && shipping.isFree ? "text-good" : shipping.status === "unserviceable" ? "text-danger" : undefined}
      />
      {cod && quote.codFeePaise > 0 ? <Row label="Cash on delivery charge" value={formatINR(quote.codFeePaise)} /> : null}
      {quote.taxBreakdown.mode === "exclusive" && quote.taxPaise > 0 ? <Row label="GST" value={formatINR(quote.taxPaise)} /> : null}
      {quote.giftCard ? <Row label={`Gift card ending ${quote.giftCard.last4}`} value={`−${formatINR(quote.giftCard.usedPaise)}`} tone="text-good" /> : null}
      <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3 text-ink">
        <dt className="text-lg font-semibold">{quote.giftCard ? "Left to pay" : "Total"}</dt>
        <dd className="narrow text-[1.7rem] font-bold leading-none tabular-nums">{formatINR(quote.duePaise)}</dd>
      </div>
      <p className="text-sm text-muted">
        {saved > 0 ? <span className="font-semibold text-good">You save {formatINR(saved)}. </span> : null}
        {quote.taxBreakdown.mode === "inclusive" ? "All taxes included." : null}
      </p>
    </dl>
  );
}
