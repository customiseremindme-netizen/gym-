"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import { useCart } from "./cart-context";

/** Goods, offers and what is left to pay before delivery. */
export function BasketTotals({ className }: { className?: string }) {
  const { cart, busy } = useCart();
  const saved = cart.mrpTotalPaise - cart.subtotalPaise + cart.discountPaise;
  return (
    <dl className={cn("space-y-1.5 text-[0.95rem] transition-opacity", busy && "opacity-60", className)}>
      {cart.discounts.length ? (
        <div className="flex justify-between gap-4">
          <dt>Items</dt>
          <dd className="tabular-nums">{formatINR(cart.subtotalPaise)}</dd>
        </div>
      ) : null}
      {cart.discounts.map((d) => (
        <div key={d.id} className="flex justify-between gap-4 text-good">
          <dt>{d.title}</dt>
          <dd className="tabular-nums">{d.type === "free_shipping" ? "Free delivery" : `−${formatINR(d.amountPaise)}`}</dd>
        </div>
      ))}
      <div className="flex items-baseline justify-between gap-4 text-ink">
        <dt className="text-lg font-semibold">Total</dt>
        <dd className="narrow text-2xl font-bold tabular-nums">{formatINR(cart.totalPaise)}</dd>
      </div>
      <p className="text-sm text-muted">
        {saved > 0 ? <span className="font-semibold text-good">You save {formatINR(saved)}. </span> : null}
        Delivery is added at checkout.
      </p>
    </dl>
  );
}

/** Goes to checkout once the shop knows about every tap. */
export function CheckoutButton({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const { cart, settled } = useCart();
  const router = useRouter();
  const [going, setGoing] = useState(false);
  const blocked = cart.lines.some((l) => l.problem);
  return (
    <>
      {blocked ? (
        <p role="alert" className="mb-2 text-sm font-semibold text-danger">
          Please fix the items marked in red first.
        </p>
      ) : null}
      <button
        type="button"
        disabled={blocked || going || cart.lines.length === 0}
        aria-busy={going}
        onClick={async () => {
          setGoing(true);
          await settled();
          onNavigate?.();
          router.push("/checkout");
          setGoing(false);
        }}
        className={buttonClass({ size: "lg" }, cn("w-full", className))}
      >
        {going ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : null}
        Go to checkout
      </button>
    </>
  );
}
