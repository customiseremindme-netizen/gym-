"use client";

import { Check, MapPin } from "lucide-react";
import { useState } from "react";
import { setDeliverToAction } from "@/app/actions/delivery";
import { useForm } from "@/lib/use-form";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { SubmitButton } from "@/components/ui/submit-button";

/** PIN code entry with the answer underneath. Used in the header and on product pages. */
export function PinForm({ pincode, product, compact }: { pincode: string | null; product?: string; compact?: boolean }) {
  const { answer, typed, action, pending } = useForm(setDeliverToAction);
  const details = answer && "details" in answer ? answer.details : [];
  return (
    <form action={action}>
      {product ? <input type="hidden" name="product" value={product} /> : null}
      <label htmlFor={product ? "pin-product" : "pin-header"} className="mb-1.5 block text-[0.95rem] font-semibold text-ink">
        {product ? "Will it reach you?" : "Your PIN code"}
      </label>
      <div className="flex gap-2">
        <Input
          id={product ? "pin-product" : "pin-header"}
          name="pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          pattern="[1-9][0-9]{5}"
          title="6 digits"
          required
          placeholder="600001"
          defaultValue={typed.pincode ?? pincode ?? ""}
          className={cn("max-w-40 tabular-nums tracking-wide", compact && "h-11")}
        />
        <SubmitButton pending={pending} variant="ink" size="md" className={compact ? undefined : "h-12"}>
          Check
        </SubmitButton>
      </div>
      <div role="status" aria-live="polite">
        {answer ? (
          <div className="mt-3 text-[0.95rem]">
            <p className={cn("font-semibold", answer.ok ? "text-good" : "text-danger")}>{answer.message}</p>
            {details.length ? (
              <ul className="mt-1 space-y-0.5 text-body">
                {details.map((d) => (
                  <li key={d} className="flex items-center gap-2">
                    <Check aria-hidden className="size-4 shrink-0 text-good" /> {d}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </form>
  );
}

/** "Deliver to 600001" in the header. */
export function DeliverTo({ pincode, className }: { pincode: string | null; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn("control flex h-11 items-center gap-1.5 text-left text-ink hover:text-leaf", className)}>
        <MapPin aria-hidden className="size-5 shrink-0" strokeWidth={1.8} />
        <span className="narrow leading-tight">
          <span className="block text-xs text-muted">Deliver to</span>
          <span className="block text-[0.95rem] font-semibold tabular-nums">{pincode ?? "Enter PIN code"}</span>
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} side="center" title="Where should we deliver?">
        <div className="px-5 pb-7 pt-5">
          <p className="mb-5 text-muted">We&apos;ll show the delivery charge and time for your area.</p>
          <PinForm pincode={pincode} />
        </div>
      </Sheet>
    </>
  );
}
