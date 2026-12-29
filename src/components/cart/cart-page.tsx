"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { pluralize } from "@/lib/utils";
import { LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { useCart } from "./cart-context";
import { CartLines } from "./cart-lines";
import { CodeForm } from "./code-form";
import { Seedlings } from "./seedlings";
import { BasketTotals, CheckoutButton } from "./totals";

export function CartPage({ promises, suggestions }: { promises: string[]; suggestions: ReactNode }) {
  const { cart, count, loaded } = useCart();
  if (!loaded) {
    return (
      <div className="wrap-site pt-8 lg:pt-12" aria-busy>
        <h1 className="display text-[2.6rem] sm:text-6xl">Basket</h1>
        <div className="mt-8 max-w-3xl space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton box h-24" />
          ))}
        </div>
      </div>
    );
  }
  if (cart.lines.length === 0 && count === 0) {
    return (
      <>
        <h1 className="sr-only">Basket</h1>
        <Empty title="Nothing in here yet" text="Vegetables, grains, oils, soap: pick anything and it waits here for you.">
          <LinkButton href="/shop">Start shopping</LinkButton>
          <LinkButton href="/account/orders" variant="outline">
            My past orders
          </LinkButton>
        </Empty>
        <div className="wrap-site mt-14">{suggestions}</div>
      </>
    );
  }
  return (
    <>
      <div className="wrap-site grid gap-x-16 pt-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:pt-12">
        <div>
          <h1 className="display text-[2.6rem] sm:text-6xl">
            Basket <span className="text-muted">{pluralize(count, "item")}</span>
          </h1>
          <CartLines className="mt-6 border-y border-line" />
          <Link href="/shop" className="mt-5 inline-flex min-h-11 items-center font-semibold text-leaf underline-offset-4 hover:underline">
            Keep shopping
          </Link>
        </div>
        <aside aria-label="Total" className="mt-6 lg:mt-0">
          <div className="box sticky top-40 overflow-hidden border border-line">
            <Seedlings freeDelivery={cart.freeDelivery} />
            <div className="space-y-4 p-5">
              <CodeForm />
              <BasketTotals />
              <CheckoutButton />
              {promises.length ? (
                <ul className="space-y-1 pt-1 text-sm text-muted">
                  {promises.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </aside>
      </div>
      <div className="wrap-site mt-14 lg:mt-20">{suggestions}</div>
    </>
  );
}
