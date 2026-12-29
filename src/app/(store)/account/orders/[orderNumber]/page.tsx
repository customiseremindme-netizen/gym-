import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { claimGuestOrders } from "@/lib/orders/claim";

/** The address used in emails to customers with an account: signs them in first, then shows the order. */
export default async function MyOrderPage({ params }: { params: Promise<{ orderNumber: string }> }) {
  const number = encodeURIComponent(decodeURIComponent((await params).orderNumber));
  const user = await requireUser(`/account/orders/${number}`);
  await claimGuestOrders(user.id);
  redirect(`/orders/${number}`);
}
