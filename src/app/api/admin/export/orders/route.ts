import type { NextRequest } from "next/server";
import { FULFILMENT_LABELS, PAYMENT_LABELS } from "@/components/admin/ui/badge";
import { orderSort, orderWhere } from "@/lib/admin/orders";
import { todayIST } from "@/lib/admin/date-range";
import { logAdminAction } from "@/lib/audit";
import { getStaffAccess } from "@/lib/auth/session";
import { csvResponse, rupees, toCsv } from "@/lib/csv";
import { getReadyPool } from "@/lib/db/install";
import { all, decode } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import { hasEmail } from "@/lib/orders/contact";
import { paymentMethodLabel } from "@/lib/orders/labels";

export const dynamic = "force-dynamic";

const time = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" });
const at = (value: string | null) => (value ? time.format(new Date(value)) : "");

/** The filtered (or ticked) orders as a spreadsheet: one line per product, like other shop systems do. */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  if (!access?.permissions.has("orders.read")) return new Response("Not allowed", { status: 403 });
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const where = orderWhere(params);
  const rows = await all(
    await getReadyPool(),
    `SELECT o.*, i.title AS item, i.variant_title AS item_variant, i.sku AS item_sku, i.quantity AS item_quantity, i.unit_price_paise AS item_price, i.discount_paise AS item_discount, i.hsn_code AS item_hsn, i.gst_rate AS item_gst
       FROM (SELECT o.* FROM orders o WHERE ${where.sql} ORDER BY ${orderSort(params)}, o.id LIMIT 5000) o JOIN order_items i ON i.order_id = o.id ORDER BY ${orderSort(params)}, o.id, i.created_at`,
    where.values,
  );
  let last = "";
  const lines = rows.map((r) => {
    const o = decode<Tables<"orders">>("orders", r)!;
    const first = o.id !== last;
    last = o.id;
    const a = (o.shipping_address ?? {}) as Record<string, string | undefined>;
    const item = [r.item, r.item_variant, r.item_sku, r.item_quantity, rupees(Number(r.item_price)), rupees(Number(r.item_discount)), r.item_hsn, r.item_gst];
    // Money and address only on the first line of an order, so columns can simply be added up.
    if (!first) return [o.order_number, ...Array(ORDER_COLUMNS.length - 1).fill(""), ...item];
    return [
      o.order_number,
      at(o.placed_at ?? o.created_at),
      o.status.replace(/_/g, " "),
      PAYMENT_LABELS[o.payment_status] ?? o.payment_status,
      FULFILMENT_LABELS[o.fulfillment_status] ?? o.fulfillment_status,
      o.customer_name,
      hasEmail(o.email) ? o.email : "",
      o.phone,
      [a.line1, a.line2, a.landmark].filter(Boolean).join(", "),
      a.city,
      a.state,
      a.pincode,
      paymentMethodLabel(o.payment_method),
      o.payment_reference,
      at(o.paid_at),
      rupees(o.subtotal_paise),
      rupees(o.discount_paise),
      (o.discounts as { code?: string | null; title: string }[] | null)?.map((d) => d.code || d.title).join(", "),
      rupees(o.shipping_paise),
      rupees(o.cod_fee_paise),
      rupees(o.tax_paise),
      rupees(o.total_paise),
      rupees(o.refunded_paise),
      o.delivery_date,
      o.delivery_slot,
      at(o.shipped_at),
      at(o.delivered_at),
      o.source === "admin" ? "Made by staff" : "Online shop",
      (o.tags as string[] | null)?.join(", "),
      o.customer_note,
      ...item,
    ];
  });
  await logAdminAction({ action: "order.export", entityType: "order", entityId: null, summary: `Exported ${new Set(rows.map((r) => r.id)).size} orders` });
  return csvResponse(`orders-${todayIST()}.csv`, toCsv([...ORDER_COLUMNS, "Product", "Pack", "SKU", "Quantity", "Price", "Item discount", "HSN", "GST %"], lines));
}

const ORDER_COLUMNS = [
  "Order",
  "Date",
  "Status",
  "Payment",
  "Delivery status",
  "Customer",
  "Email",
  "Phone",
  "Address",
  "City",
  "State",
  "PIN code",
  "Paid by",
  "Payment number",
  "Paid on",
  "Subtotal",
  "Discount",
  "Offer",
  "Delivery charge",
  "Cash on delivery charge",
  "GST",
  "Total",
  "Refunded",
  "Delivery day",
  "Delivery time",
  "Sent on",
  "Delivered on",
  "Came from",
  "Tags",
  "Customer note",
];
