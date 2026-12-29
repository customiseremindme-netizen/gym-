"use client";

import { ShoppingBasket } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { formatINR } from "@/lib/money";
import { pluralize } from "@/lib/utils";
import { useCart } from "@/components/cart/cart-context";

/** Opens the basket (on the basket and checkout pages there is nothing to open). */
export function useOpenBasket() {
  const { setOpen } = useCart();
  const path = usePathname();
  const router = useRouter();
  return () => (path === "/cart" || path === "/checkout" ? router.push("/cart") : setOpen(true));
}

export function BasketButton() {
  const { count, cart, loaded } = useCart();
  const open = useOpenBasket();
  return (
    <button type="button" onClick={open} aria-label={count ? `Open basket, ${pluralize(count, "item")}` : "Open basket"} className="control flex h-11 items-center gap-2.5 bg-accent px-3.5 text-on-accent hover:brightness-95 lg:h-12 lg:px-4">
      <ShoppingBasket aria-hidden className="size-6" strokeWidth={1.8} />
      <span className="narrow text-left font-bold leading-tight tabular-nums">
        {count && loaded ? (
          <>
            <span className="hidden text-xs font-semibold lg:block">{pluralize(count, "item")}</span>
            <span className="hidden lg:block">{formatINR(cart.totalPaise)}</span>
            <span className="lg:hidden">{count}</span>
          </>
        ) : (
          <span className="hidden lg:block">Basket</span>
        )}
      </span>
    </button>
  );
}
