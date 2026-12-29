import { redirect } from "next/navigation";

/** Short address for the UPI payment page of an order (it is on the order's own page). */
export default async function PayByUpiPage({ params, searchParams }: { params: Promise<{ orderNumber: string }>; searchParams: Promise<{ token?: string }> }) {
  const [{ orderNumber }, { token }] = await Promise.all([params, searchParams]);
  redirect(`/orders/${encodeURIComponent(decodeURIComponent(orderNumber))}${typeof token === "string" ? `?token=${encodeURIComponent(token)}` : ""}`);
}
