import Link from "next/link";
import type { CatalogItem } from "@/lib/data/catalog";
import { formatINR } from "@/lib/money";
import type { MyOrder } from "@/lib/orders/mine";
import { orderStatusLabel } from "@/lib/orders/view";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { formatDate, pluralize } from "@/lib/utils";
import { BuyAgain } from "@/components/orders/buy-again";
import { StatusChip } from "@/components/orders/status-chip";
import { LinkButton } from "@/components/ui/button";
import { toneVars } from "@/components/ui/plot";
import { ProductPicture } from "@/components/ui/product-picture";

export function OrderRow({ order, products }: { order: MyOrder; products: Map<string, CatalogItem> }) {
  const href = `/orders/${order.order_number}`;
  const shown = order.items.slice(0, 5);
  const pieces = order.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <li className="py-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h3 className="narrow text-xl font-bold">
            <Link href={href} className="underline-offset-4 hover:underline">
              {order.order_number}
            </Link>
          </h3>
          <p className="text-muted">
            {formatDate(order.placed_at ?? order.created_at)}, {pluralize(pieces, "item")}, {formatINR(order.total_paise)}
          </p>
        </div>
        <StatusChip status={orderStatusLabel(order)} />
      </div>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <ul className="flex gap-2">
          {shown.map((i) => {
            const product = i.product_id ? products.get(i.product_id) : undefined;
            const picture = product?.image ?? (i.image_url ? { url: i.image_url, alt: "", kind: "photo" as const } : null);
            return (
              <li key={i.id} title={i.title} className="box size-14 overflow-hidden bg-(--tint) sm:size-16" style={toneVars(product?.tone ?? "leaf")}>
                <span className="sr-only">
                  {i.quantity} × {i.title}
                </span>
                <ProductPicture image={picture ? { ...picture, alt: "" } : null} title={i.title} sizes={PHOTO_SHOWN.thumb} pad="p-1" />
              </li>
            );
          })}
          {order.items.length > shown.length ? <li className="box narrow grid size-14 place-items-center bg-wash font-semibold sm:size-16">+{order.items.length - shown.length}</li> : null}
        </ul>
        <div className="flex gap-2">
          {order.status === "pending_payment" ? null : <BuyAgain size="sm" items={order.items.flatMap((i) => (i.variant_id ? [{ variantId: i.variant_id, quantity: i.quantity }] : []))} />}
          <LinkButton href={href} size="sm" variant={order.status === "pending_payment" ? "primary" : "outline"}>
            {order.status === "pending_payment" ? "Pay now" : "See order"}
          </LinkButton>
        </div>
      </div>
    </li>
  );
}
