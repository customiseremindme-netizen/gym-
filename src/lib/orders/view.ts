import "server-only";
import { getServiceDb } from "@/lib/db/client";
import { getSessionUser, getStaffAccess } from "@/lib/auth/session";
import { safeEqual, sha256Hex } from "@/lib/security/tokens";
import type { TaxBreakdown } from "@/lib/commerce/types";

export type OrderItemView = {
  id: string;
  title: string;
  variant_title: string | null;
  sku: string | null;
  image_url: string | null;
  unit_price_paise: number;
  mrp_paise: number;
  quantity: number;
  line_total_paise: number;
  discount_paise: number;
  shipped_quantity: number;
  returned_quantity: number;
  hsn_code: string | null;
  gst_rate: number | null;
  product_id: string | null;
  variant_id: string | null;
};

export type ShipmentView = {
  id: string;
  carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  status: string;
  shipped_at: string | null;
  delivered_at: string | null;
  shipment_items: { order_item_id: string; quantity: number }[];
  shipment_events: { id: number; status: string; description: string | null; location: string | null; occurred_at: string }[];
};

export type ReturnView = {
  id: string;
  status: string;
  reason: string;
  details: string | null;
  items: { order_item_id: string; quantity: number }[];
  preferred: string | null;
  reply: string | null;
  created_at: string;
};

export type OrderView = {
  id: string;
  order_number: string;
  user_id: string | null;
  email: string;
  phone: string;
  customer_name: string;
  shipping_address: Record<string, string>;
  billing_address: Record<string, string> | null;
  status: string;
  payment_status: string;
  fulfillment_status: string;
  payment_method: string;
  subtotal_paise: number;
  discount_paise: number;
  shipping_paise: number;
  cod_fee_paise: number;
  tax_paise: number;
  prices_include_tax: boolean;
  tax_breakdown: TaxBreakdown | Record<string, never>;
  total_paise: number;
  refunded_paise: number;
  gift_card_paise: number;
  discount_code: string | null;
  discounts: { title: string; code: string | null; amount_paise: number }[];
  shipping_method: string | null;
  delivery_date: string | null;
  delivery_slot: string | null;
  customer_note: string | null;
  payment_reference: string | null;
  reservation_expires_at: string | null;
  placed_at: string | null;
  paid_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  delivered_at: string | null;
  created_at: string;
  items: OrderItemView[];
  events: { id: number; type: string; message: string; created_at: string }[];
  shipments: ShipmentView[];
  returns: ReturnView[];
};

const ORDER_SELECT = `
  id, order_number, user_id, email, phone, customer_name, shipping_address, billing_address, status, payment_status,
  fulfillment_status, payment_method, subtotal_paise, discount_paise, shipping_paise, cod_fee_paise, tax_paise,
  prices_include_tax, tax_breakdown, total_paise, refunded_paise, gift_card_paise, discount_code, discounts, shipping_method,
  delivery_date, delivery_slot, customer_note, payment_reference, reservation_expires_at,
  placed_at, paid_at, cancelled_at, cancel_reason, delivered_at, created_at, access_token_hash,
  order_items ( id, title, variant_title, sku, image_url, unit_price_paise, mrp_paise, quantity, line_total_paise, discount_paise,
    shipped_quantity, returned_quantity, hsn_code, gst_rate, product_id, variant_id, created_at ),
  order_events ( id, type, message, visibility, created_at ),
  shipments ( id, carrier, tracking_number, tracking_url, status, shipped_at, delivered_at, created_at,
    shipment_items ( order_item_id, quantity ),
    shipment_events ( id, status, description, location, occurred_at ) ),
  return_requests ( id, status, reason, details, items, preferred, reply, created_at )
`;

/** What an order number looks like (the letters come from Settings → Store details). */
export const ORDER_NUMBER = /^[A-Z0-9]{2,8}-\d{3,}$/;

/**
 * Returns an order ONLY to someone allowed to see it:
 * - the signed-in customer who placed it,
 * - anyone holding the private link token from the confirmation page/email,
 * - staff with order permissions (when allowStaff is true).
 * Otherwise returns null (we never reveal whether an order number exists).
 */
export async function getOrderForViewer(
  orderNumber: string,
  token: string | null,
  options: { allowStaff?: boolean } = {},
): Promise<OrderView | null> {
  if (!ORDER_NUMBER.test(orderNumber)) return null;
  const admin = getServiceDb();
  if (!admin) return null;
  const { data } = await admin.from("orders").select(ORDER_SELECT).eq("order_number", orderNumber).maybeSingle();
  if (!data) return null;

  const user = await getSessionUser();
  const isOwner = !!user && data.user_id === user.id;
  const hasToken = !!token && token.length >= 20 && safeEqual(sha256Hex(token), data.access_token_hash);
  let isStaff = false;
  if (!isOwner && !hasToken && options.allowStaff) {
    isStaff = !!(await getStaffAccess())?.permissions.has("orders.read");
  }
  if (!isOwner && !hasToken && !isStaff) return null;

  const { access_token_hash: _hash, order_items, order_events, shipments, return_requests, ...rest } = data;
  void _hash;
  return {
    ...(rest as unknown as Omit<OrderView, "items" | "events" | "shipments" | "returns">),
    items: (order_items ?? []) as OrderItemView[],
    events: (order_events ?? [])
      .filter((e) => e.visibility === "customer")
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
      .map(({ id, type, message, created_at }) => ({ id, type, message, created_at })),
    shipments: [...(shipments ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .filter((s) => s.status !== "cancelled")
      .map((s) => ({ ...s, shipment_items: s.shipment_items ?? [], shipment_events: [...(s.shipment_events ?? [])].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)) })) as ShipmentView[],
    returns: ([...(return_requests ?? [])] as unknown as ReturnView[]).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  };
}

export type StatusTone = "good" | "info" | "wait" | "bad" | "plain";

/** One line that says where an order is, for customers. */
export function orderStatusLabel(order: Pick<OrderView, "status" | "payment_status" | "fulfillment_status" | "payment_method">): { label: string; tone: StatusTone } {
  if (order.status === "pending_payment") return { label: "Waiting for payment", tone: "wait" };
  if (order.status === "expired") return { label: "Not paid in time", tone: "plain" };
  if (order.status === "payment_failed") return { label: "Payment failed", tone: "bad" };
  if (order.status === "cancelled") return { label: "Cancelled", tone: "bad" };
  if (order.payment_status === "refunded") return { label: "Refunded", tone: "plain" };
  switch (order.fulfillment_status) {
    case "delivered":
      return { label: "Delivered", tone: "good" };
    case "shipped":
      return { label: "On its way", tone: "info" };
    case "partially_shipped":
      return { label: "Partly on its way", tone: "info" };
    case "packed":
      return { label: "Packed", tone: "info" };
    case "processing":
      return { label: "Being prepared", tone: "info" };
    case "returned":
      return { label: "Returned", tone: "plain" };
    default:
      return { label: "Confirmed", tone: "good" };
  }
}

const DAY = 86_400_000;

/**
 * Which items a customer can still send back, and until when.
 * Fresh items have a shorter window than packed ones (Settings → Returns).
 */
export function returnableItems(
  order: Pick<OrderView, "status" | "fulfillment_status" | "delivered_at" | "items" | "returns">,
  settings: { enabled: boolean; window_days: number; fresh_window_days: number },
  perishable: Set<string>,
  now = new Date(),
): { item: OrderItemView; max: number; until: Date }[] {
  if (!settings.enabled || order.status !== "placed" || !order.delivered_at) return [];
  const delivered = new Date(order.delivered_at).getTime();
  const asked = new Map<string, number>();
  for (const r of order.returns) {
    if (["declined", "cancelled", "received", "completed"].includes(r.status)) continue;
    for (const i of r.items) asked.set(i.order_item_id, (asked.get(i.order_item_id) ?? 0) + i.quantity);
  }
  return order.items
    .map((item) => {
      const days = item.product_id && perishable.has(item.product_id) ? settings.fresh_window_days : settings.window_days;
      return { item, max: item.shipped_quantity - item.returned_quantity - (asked.get(item.id) ?? 0), until: new Date(delivered + days * DAY) };
    })
    .filter((r) => r.max > 0 && r.until.getTime() > now.getTime());
}
