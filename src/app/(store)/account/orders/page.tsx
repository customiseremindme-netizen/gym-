import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getCatalogItems } from "@/lib/data/catalog";
import { getMyOrders } from "@/lib/orders/mine";
import { OrderRow } from "@/components/account/order-row";
import { LinkButton } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";

export const metadata: Metadata = { title: "My orders" };

export default async function MyOrdersPage() {
  const user = await requireUser("/account/orders");
  const orders = await getMyOrders(user.id);
  if (orders.length === 0) {
    return (
      <Empty title="No orders yet" text="Everything you order with this email shows up here.">
        <LinkButton href="/shop">Start shopping</LinkButton>
        <LinkButton href="/track-order" variant="outline">
          Find an order
        </LinkButton>
      </Empty>
    );
  }
  const catalog = await getCatalogItems([...new Set(orders.flatMap((o) => o.items.flatMap((i) => i.product_id ?? [])))]);
  const products = new Map(catalog.map((p) => [p.id, p]));
  return (
    <>
      <h1 className="sr-only">My orders</h1>
      <ul className="divide-y divide-line border-b border-line">
        {orders.map((o) => (
          <OrderRow key={o.id} order={o} products={products} />
        ))}
      </ul>
    </>
  );
}
