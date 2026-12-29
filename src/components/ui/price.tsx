import { discountPercent, formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";

export function Price({ paise, mrpPaise, size = "md", className }: { paise: number; mrpPaise?: number | null; size?: "sm" | "md" | "lg"; className?: string }) {
  const cut = mrpPaise && mrpPaise > paise ? mrpPaise : null;
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2", className)}>
      <span className={cn("narrow font-bold tabular-nums text-ink", { sm: "text-base", md: "text-xl", lg: "text-[2.1rem] leading-none" }[size])}>
        {cut ? <span className="sr-only">Price </span> : null}
        {formatINR(paise)}
      </span>
      {cut ? (
        <span className={cn("tabular-nums text-muted", size === "lg" ? "text-lg" : "text-sm")}>
          <span className="sr-only">MRP </span>
          <s>{formatINR(cut)}</s>
        </span>
      ) : null}
      {cut && size === "lg" ? <span className="narrow text-lg font-semibold text-good">{discountPercent(cut, paise)}% off</span> : null}
    </p>
  );
}

/** "₹12.50 per 100 g": lets people compare pack sizes. Null when the pack has no measure. */
export function unitPrice(paise: number, amount: number | null, unit: string | null): string | null {
  if (!amount || !unit || amount <= 0) return null;
  const u = unit.toLowerCase();
  if (u === "g" || u === "ml") return amount === 100 ? null : `${formatINR(Math.round((paise / amount) * 100))} per 100 ${u}`;
  if (u === "kg" || u === "l" || u === "litre") return `${formatINR(Math.round(paise / amount))} per ${u === "kg" ? "kg" : "litre"}`;
  return amount === 1 ? null : `${formatINR(Math.round(paise / amount))} each`;
}
