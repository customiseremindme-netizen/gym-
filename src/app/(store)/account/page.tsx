import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import { getCatalogItems } from "@/lib/data/catalog";
import { getMyOrders } from "@/lib/orders/mine";
import { orderStatusLabel } from "@/lib/orders/view";
import { OrderRow } from "@/components/account/order-row";
import { OrderProgress } from "@/components/orders/progress";
import { ProductRail } from "@/components/product/product-rail";
import { LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { MoreLink } from "@/components/ui/section-heading";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser("/account");
  const orders = await getMyOrders(user.id);
  if (orders.length === 0) {
    return (
      <Empty title="No orders yet" text="Once you order, you can follow it here and buy the same things again.">
        <LinkButton href="/shop">Start shopping</LinkButton>
      </Empty>
    );
  }
  const ids = [...new Set(orders.flatMap((o) => o.items.flatMap((i) => i.product_id ?? [])))];
  const catalog = await getCatalogItems(ids);
  const products = new Map(catalog.map((p) => [p.id, p]));
  const moving = orders.filter((o) => o.status === "placed" && !["delivered", "returned"].includes(o.fulfillment_status)).slice(0, 3);
  const latest = orders.filter((o) => !moving.includes(o)).slice(0, 2);
  const again = ids.flatMap((id) => products.get(id) ?? []).filter((p) => p.variants.some((v) => v.available > 0));
  return (
    <>
      <h1 className="sr-only">Overview</h1>
      {moving.map((o) => (
        <section key={o.id} className="box mb-5 border border-line p-5 sm:p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6">
            <h2 className="display-md text-2xl">
              {o.order_number}: {orderStatusLabel(o).label.toLowerCase()}
            </h2>
            <Link href={`/orders/${o.order_number}`} className="flex min-h-11 items-center font-semibold text-leaf underline-offset-4 hover:underline">
              See order
            </Link>
          </div>
          <OrderProgress fulfillment={o.fulfillment_status} className="max-w-3xl" />
          {o.delivery_date ? (
            <p className="mt-4">
              Arrives <strong className="font-semibold text-ink">{dayLabel(o.delivery_date)}</strong>
              {o.delivery_slot ? `, ${o.delivery_slot}` : ""}
            </p>
          ) : null}
        </section>
      ))}
      {again.length ? (
        <div className="mt-10">
          <ProductRail heading="Buy again" items={again} />
        </div>
      ) : null}
      {latest.length ? (
        <section className="mt-12">
          <div className="flex items-end justify-between">
            <h2 className="display text-[2.1rem]">Earlier orders</h2>
            <MoreLink href="/account/orders">All orders</MoreLink>
          </div>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {latest.map((o) => (
              <OrderRow key={o.id} order={o} products={products} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
