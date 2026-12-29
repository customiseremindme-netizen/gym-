import { cn } from "@/lib/utils";

const STAGES = ["Confirmed", "Packed", "On its way", "Delivered"] as const;

/** How far an order has come: 0 confirmed … 3 delivered. */
export function stageOf(fulfillment: string): number {
  if (fulfillment === "delivered" || fulfillment === "returned") return 3;
  if (fulfillment === "shipped" || fulfillment === "partially_shipped") return 2;
  if (fulfillment === "packed") return 1;
  return 0;
}

/** The order as a row that grows: a sprout when it is confirmed, a full plant when it arrives. */
export function OrderProgress({ fulfillment, className }: { fulfillment: string; className?: string }) {
  const now = stageOf(fulfillment);
  return (
    <ol className={cn("grid grid-cols-4", className)}>
      {STAGES.map((stage, i) => {
        const reached = i <= now;
        const height = 12 + i * 11;
        const leaf = 0.55 + i * 0.2;
        return (
          <li key={stage} aria-current={i === now ? "step" : undefined} className="relative">
            <svg aria-hidden viewBox="0 0 120 64" className="block h-16 w-full" preserveAspectRatio="xMinYMax meet">
              {reached ? (
                <g transform="translate(16 60)" stroke="var(--color-leaf)" strokeWidth="2.6" strokeLinecap="round" fill="none">
                  <path d={`M0 0V${-height}`} />
                  {Array.from({ length: i + 1 }, (_, n) => (
                    <g key={n} transform={`translate(0 ${-height + n * 11}) scale(${leaf})`} fill="var(--color-leaf)" stroke="none">
                      <path d="M0 0c0-6-4-9-11-9 0 6 4 9 11 9Z" />
                      <path d="M0 3c0-7 4-10 12-10 0 7-4 10-12 10Z" />
                    </g>
                  ))}
                </g>
              ) : (
                <circle cx="16" cy="58" r="3" fill="var(--color-line-strong)" />
              )}
            </svg>
            <span aria-hidden className={cn("block h-0.5", i < now ? "bg-leaf" : i === now ? "bg-gradient-to-r from-leaf to-line" : "bg-line")} />
            <span className={cn("mt-2 block pr-2 text-sm sm:text-base", i === now ? "font-semibold text-ink" : reached ? "text-body" : "text-muted")}>
              {stage}
              <span className="sr-only">{i < now ? " (done)" : i === now ? " (now)" : " (still to come)"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
