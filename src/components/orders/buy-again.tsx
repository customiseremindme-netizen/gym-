"use client";

import { LoaderCircle, RotateCw } from "lucide-react";
import { useState } from "react";
import { useCart } from "@/components/cart/cart-context";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** Puts everything from an old order that is still sold into the basket. */
export function BuyAgain({ items, ...look }: { items: { variantId: string; quantity: number }[] } & Pick<React.ComponentProps<typeof Button>, "size" | "variant" | "className">) {
  const { addMany, setOpen } = useCart();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (items.length === 0) return null;
  return (
    <Button
      variant="outline"
      {...look}
      disabled={busy}
      aria-busy={busy}
      onClick={async () => {
        setBusy(true);
        const answer = await addMany(items);
        setBusy(false);
        if (answer.message) toast(answer.message, { tone: answer.ok ? "plain" : "bad" });
        if (answer.ok) setOpen(true);
      }}
    >
      {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <RotateCw aria-hidden className="size-4" />}
      Buy again
    </Button>
  );
}
