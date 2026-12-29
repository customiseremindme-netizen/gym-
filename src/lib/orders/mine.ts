import "server-only";
import { getUserDb } from "@/lib/db/client";
import { logError } from "@/lib/monitoring";
import { claimGuestOrders } from "./claim";

/** A customer's orders for their account pages, newest first. */
export async function getMyOrders(userId: string) {
  await claimGuestOrders(userId);
  const db = await getUserDb();
  if (!db) return [];
  const { data, error } = await db
    .from("orders")
    .select(
      "id, order_number, status, payment_status, fulfillment_status, payment_method, total_paise, delivery_date, delivery_slot, placed_at, created_at, order_items ( id, product_id, variant_id, title, variant_title, quantity, image_url )",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) logError("orders.mine", error);
  // Orders that were never paid and ran out are of no use to anyone here.
  return (data ?? []).filter((o) => o.status !== "expired").map((o) => ({ ...o, items: o.order_items ?? [] }));
}

export type MyOrder = Awaited<ReturnType<typeof getMyOrders>>[number];
