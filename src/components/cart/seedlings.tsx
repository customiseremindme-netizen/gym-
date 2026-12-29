import { formatINR } from "@/lib/money";
import type { CartView } from "@/lib/commerce/cart";

const COUNT = 6;

/** One plant, from bare soil (0) to full height (1). */
function Seedling({ x, growth }: { x: number; growth: number }) {
  const height = 5 + growth * 17;
  const leaf = 0.25 + growth * 0.75;
  return (
    <g transform={`translate(${x} 30)`} stroke="var(--color-leaf)" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity={growth > 0 ? 1 : 0.35}>
      <path d={`M0 0V${-height}`} style={{ transition: "all .5s" }} />
      {growth > 0 ? (
        <>
          <path transform={`translate(0 ${-height}) scale(${leaf})`} d="M0 0c0-6-4-9-11-9 0 6 4 9 11 9Z" fill="var(--color-leaf)" stroke="none" />
          <path transform={`translate(0 ${-height + 3}) scale(${leaf})`} d="M0 0c0-7 4-10 12-10 0 7-4 10-12 10Z" fill="var(--color-leaf)" stroke="none" />
        </>
      ) : null}
    </g>
  );
}

/** How far the basket is from free delivery, as a row of plants coming up. */
export function Seedlings({ freeDelivery }: { freeDelivery: CartView["freeDelivery"] }) {
  if (!freeDelivery) return null;
  const { thresholdPaise, remainingPaise } = freeDelivery;
  const done = remainingPaise <= 0;
  const progress = done ? 1 : thresholdPaise > 0 ? 1 - remainingPaise / thresholdPaise : 0;
  return (
    <div className="flex items-end gap-4 bg-wash px-5 py-3">
      <p className="flex-1 pb-0.5 text-[0.95rem] leading-snug text-body">
        {done ? (
          <strong className="font-semibold text-good">Delivery is free on this order.</strong>
        ) : (
          <>
            Add <strong className="font-semibold text-ink">{formatINR(remainingPaise)}</strong> more for free delivery
          </>
        )}
      </p>
      <svg aria-hidden viewBox="0 0 150 34" className="h-9 w-40 shrink-0">
        <path d="M0 31.5h150" stroke="var(--color-line-strong)" strokeWidth="2.5" strokeDasharray="9 5" />
        {Array.from({ length: COUNT }, (_, i) => (
          <Seedling key={i} x={14 + i * 24.5} growth={Math.max(0, Math.min(1, progress * COUNT - i))} />
        ))}
      </svg>
    </div>
  );
}
