"use client";

import { BadgePercent, ChevronRight, Gift, ShoppingBasket, Truck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DISCOUNT_KINDS, type DiscountKind } from "@/lib/commerce/discount-draft";
import { Button } from "../ui/button";
import { Modal } from "../ui/modal";

const ICONS: Record<DiscountKind, LucideIcon> = { products: BadgePercent, order: ShoppingBasket, buy: Gift, shipping: Truck };

/** First the kind of discount, then its page. */
export function NewDiscount() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        Create discount
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="What kind of discount?" flush>
        <ul className="divide-y divide-ad-line">
          {(Object.keys(DISCOUNT_KINDS) as DiscountKind[]).map((kind) => {
            const Icon = ICONS[kind];
            return (
              <li key={kind}>
                <Link href={`/admin/discounts/new?kind=${kind}`} className="flex items-center gap-3 px-4 py-3 hover:bg-ad-hover">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ad-fill">
                    <Icon aria-hidden className="size-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{DISCOUNT_KINDS[kind].label}</span>
                    <span className="block text-ad-sub">{DISCOUNT_KINDS[kind].hint}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 text-ad-sub" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Modal>
    </>
  );
}
