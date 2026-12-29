"use client";

import { LoaderCircle, Tag, X } from "lucide-react";
import { useId, useState } from "react";
import { formatINR } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useCart } from "./cart-context";

/** Discount code: type it in, or see the one in use. */
export function CodeForm({ onChanged }: { /** Called after the basket has a different code (checkout prices everything again). */ onChanged?: () => void }) {
  const { cart, applyCode } = useCart();
  const [open, setOpen] = useState(false);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async (code: string | null) => {
    setBusy(true);
    setError(null);
    const answer = await applyCode(code);
    setBusy(false);
    if (!answer.ok && code) setError(answer.message ?? "We couldn't use that code.");
    if (answer.ok) setOpen(false);
    onChanged?.();
  };

  if (cart.code) {
    const used = cart.discounts.find((d) => d.code === cart.code);
    return (
      <div>
        <p className="flex items-center gap-2 text-[0.95rem]">
          <Tag aria-hidden className="size-4 text-leaf" />
          <span className="flex-1">
            Code <strong className="font-semibold text-ink">{cart.code}</strong>
            {used ? <span className="text-good"> saves {used.type === "free_shipping" ? "the delivery charge" : formatINR(used.amountPaise)}</span> : null}
          </span>
          <button type="button" onClick={() => void apply(null)} disabled={busy} className="tap text-muted hover:text-ink" aria-label={`Remove code ${cart.code}`}>
            {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <X aria-hidden className="size-4" />}
          </button>
        </p>
        {cart.codeError ? (
          <p role="alert" className="mt-1 text-sm font-medium text-danger">
            {cart.codeError}
          </p>
        ) : null}
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-8 items-center gap-2 text-[0.95rem] font-semibold text-leaf hover:underline">
        <Tag aria-hidden className="size-4" /> Add a discount code
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const code = String(new FormData(e.currentTarget).get("code") ?? "").trim();
        if (code) void apply(code);
      }}
    >
      <label htmlFor={id} className="mb-1.5 block text-[0.95rem] font-semibold text-ink">
        Discount code
      </label>
      <div className="flex gap-2">
        <Input id={id} name="code" autoFocus autoComplete="off" autoCapitalize="characters" maxLength={40} className="h-11 uppercase" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
        <Button type="submit" variant="ink" disabled={busy}>
          {busy ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : null}
          Apply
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
