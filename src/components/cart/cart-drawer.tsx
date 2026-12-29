"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { pluralize } from "@/lib/utils";
import { LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Sheet } from "@/components/ui/sheet";
import { useCart } from "./cart-context";
import { CartLines } from "./cart-lines";
import { CodeForm } from "./code-form";
import { Seedlings } from "./seedlings";
import { BasketTotals, CheckoutButton } from "./totals";

/** The basket, over the page the visitor is on. */
export function CartDrawer() {
  const { cart, count, loaded, open, setOpen } = useCart();
  const path = usePathname();
  useEffect(() => setOpen(false), [path, setOpen]);
  const close = () => setOpen(false);
  const empty = loaded && cart.lines.length === 0 && count === 0;
  return (
    <Sheet
      open={open}
      onClose={close}
      title={count ? `Basket, ${pluralize(count, "item")}` : "Basket"}
      footer={
        empty || !loaded ? null : (
          <div className="space-y-3">
            <CodeForm />
            <BasketTotals />
            <CheckoutButton onNavigate={close} />
          </div>
        )
      }
    >
      {empty ? (
        <Empty title="Nothing in here yet" text="Vegetables, grains, oils, soap: pick anything and it waits here for you.">
          <LinkButton href="/shop" onClick={close}>
            Start shopping
          </LinkButton>
        </Empty>
      ) : (
        <>
          <Seedlings freeDelivery={cart.freeDelivery} />
          {loaded ? <CartLines onNavigate={close} className="px-5" /> : <div className="space-y-4 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton box h-22" />)}</div>}
        </>
      )}
    </Sheet>
  );
}
