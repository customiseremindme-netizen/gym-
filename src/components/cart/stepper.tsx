"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** − 2 +  The minus becomes a bin at one, because the next tap takes the product out. */
export function Stepper({ quantity, max, onChange, label, size = "md", className }: { quantity: number; max: number; onChange: (quantity: number) => void; /** What is being counted, for screen readers. */ label: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const height = { sm: "h-9", md: "h-10", lg: "h-13" }[size];
  const button = cn("grid place-items-center hover:brightness-95 active:brightness-90 disabled:opacity-40", { sm: "w-9", md: "w-10", lg: "w-13" }[size], height);
  return (
    <div role="group" aria-label={`Quantity of ${label}`} className={cn("control inline-flex items-stretch overflow-hidden bg-accent text-on-accent", className)}>
      <button type="button" className={cn(button, "bg-accent")} onClick={() => onChange(quantity - 1)} aria-label={quantity <= 1 ? `Remove ${label}` : `One less ${label}`}>
        {quantity <= 1 ? <Trash2 aria-hidden className="size-4" /> : <Minus aria-hidden className="size-4" strokeWidth={2.5} />}
      </button>
      <output aria-live="polite" className={cn("narrow grid min-w-8 flex-1 place-items-center font-bold tabular-nums", size === "lg" ? "text-xl" : "text-base")}>
        {quantity}
      </output>
      <button type="button" className={cn(button, "bg-accent")} onClick={() => onChange(quantity + 1)} disabled={quantity >= max} aria-label={`One more ${label}`}>
        <Plus aria-hidden className="size-4" strokeWidth={2.5} />
      </button>
    </div>
  );
}
