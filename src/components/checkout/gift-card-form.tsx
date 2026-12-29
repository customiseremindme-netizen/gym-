"use client";

import { Gift, LoaderCircle, X } from "lucide-react";
import { useId, useState } from "react";
import type { QuoteSummary } from "@/app/actions/checkout";
import { formatINR } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

/** Pay all or part of the order with a gift card. */
export function GiftCardForm({ code, onChange, quote, busy }: { code: string; onChange: (code: string) => void; quote: QuoteSummary | null; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const used = code ? quote?.giftCard : null;
  if (used) {
    return (
      <p className="flex items-center gap-2 text-[0.95rem]">
        <Gift aria-hidden className="size-4 text-leaf" />
        <span className="flex-1">
          Gift card ending <strong className="font-semibold text-ink">{used.last4}</strong>
          {used.leftPaise > 0 ? <span className="text-muted">, {formatINR(used.leftPaise)} stays on it</span> : null}
        </span>
        <button type="button" onClick={() => onChange("")} className="tap text-muted hover:text-ink" aria-label="Don't use this gift card">
          <X aria-hidden className="size-4" />
        </button>
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-8 items-center gap-2 text-[0.95rem] font-semibold text-leaf hover:underline">
        <Gift aria-hidden className="size-4" /> Use a gift card
      </button>
    );
  }
  const error = code && !busy ? quote?.giftCardError : null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onChange(String(new FormData(e.currentTarget).get("card") ?? "").trim());
      }}
    >
      <label htmlFor={id} className="mb-1.5 block text-[0.95rem] font-semibold text-ink">
        Gift card number
      </label>
      <div className="flex gap-2">
        <Input id={id} name="card" autoFocus autoComplete="off" autoCapitalize="characters" maxLength={40} placeholder="GIFT-XXXX-XXXX-XXXX" className="h-11 uppercase" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
        <Button type="submit" variant="ink" disabled={busy}>
          {busy && code ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : null}
          Use
        </Button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
