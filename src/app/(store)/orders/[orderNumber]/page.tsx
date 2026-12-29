import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getOrderForViewer } from "@/lib/orders/view";
import { OrderDetail } from "@/components/orders/order-detail";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function OrderPage({ params, searchParams }: { params: Promise<{ orderNumber: string }>; searchParams: Promise<{ token?: string; new?: string; payment?: string }> }) {
  const [{ orderNumber }, { token, new: fresh, payment }] = await Promise.all([params, searchParams]);
  const number = decodeURIComponent(orderNumber);
  const order = await getOrderForViewer(number, typeof token === "string" ? token : null);
  // Never says whether such an order exists: anyone without the private link looks it up with its email or phone.
  if (!order) redirect(`/track-order?order=${encodeURIComponent(number.slice(0, 20))}`);
  return <OrderDetail order={order} token={typeof token === "string" ? token : null} isNew={fresh === "1" || payment === "success"} payment={payment} />;
}
