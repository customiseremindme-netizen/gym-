import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Stars filled to the real average. */
export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className={cn("relative inline-flex size-fit", className)}>
      {[0, 1].map((layer) => (
        <span key={layer} aria-hidden className={cn("flex gap-0.5", layer ? "absolute inset-y-0 left-0 overflow-hidden text-[#d98b00]" : "text-line")} style={layer ? { width: `${(value / 5) * 100}%` } : undefined}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} className="size-[1em] shrink-0 fill-current" strokeWidth={0} />
          ))}
        </span>
      ))}
    </span>
  );
}
