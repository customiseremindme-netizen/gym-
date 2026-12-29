"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import { newGiftCardCode } from "@/lib/commerce/gift-cards";
import { confirmManualUpiPayment, reconcileOrderPayment } from "@/lib/commerce/payments";
import { sendCartReminder } from "@/lib/commerce/recovery";
import { retaxForState } from "@/lib/commerce/tax";
import type { TaxBreakdown } from "@/lib/commerce/types";
import { requireServiceDb } from "@/lib/db/client";
import type { Json } from "@/lib/db/database.types";
import { formatINR, rupeesToPaise } from "@/lib/money";
import { logError } from "@/lib/monitoring";
import { sendGiftCard } from "@/lib/notifications/gift-cards";
import { notifyOrder, trackingExtra, type OrderTemplate } from "@/lib/notifications/order-notifications";
import { notifyReturnDecision } from "@/lib/notifications/returns";
import { emailForPhone, hasEmail } from "@/lib/orders/contact";
import { isPhonePeConfigured, PhonePeError, refundPhonePePayment } from "@/lib/payments/phonepe";
import { createRazorpayRefund, isRazorpayConfigured, RazorpayError } from "@/lib/payments/razorpay";
import { randomToken, sha256Hex } from "@/lib/security/tokens";
import { getAllSettings, getSetting } from "@/lib/settings";
import { shipmentTrackingUrl } from "@/lib/shipping/couriers";
import { createShiprocketOrder, isShiprocketConfigured, ShiprocketError } from "@/lib/shipping/shiprocket";
import { syncShiprocketShipment } from "@/lib/shipping/tracking-sync";
import { getRequestSiteUrl } from "@/lib/site-url";
import { pluralize } from "@/lib/utils";
import { addressSchema, emailSchema, phoneSchema } from "@/lib/validation/common";

const id = z.uuid();
const ids = z.array(z.uuid()).min(1).max(250);
const text = (max: number) => z.string().trim().max(max).catch("");

const REASONS: [string, string][] = [
  ["ORDER_NOT_PAID", "This order hasn't been paid yet."],
  ["ORDER_NOT_PLACED", "Only confirmed orders can be updated."],
  ["ORDER_NOT_FOUND", "We couldn't find that order."],
  ["CANNOT_CANCEL_SHIPPED", "Something from this order was already sent, so it can't be cancelled. Use a refund instead."],
  ["REFUND_EXCEEDS_PAYMENT", "That is more than the customer paid online."],
  ["REFUND_EXCEEDS_GIFT_CARD", "That is more than was taken from the gift card."],
  ["REFUND_EXCEEDS_TOTAL", "That is more than what is left to refund."],
  ["NOT_COD_PENDING", "This order isn't waiting for a cash on delivery payment."],
  ["NOT_WAITING_FOR_PAYMENT", "This order isn't waiting for a payment."],
  ["SHIP_TOO_MANY", "Some of these items were already sent. Refresh the page and try again."],
  ["NO_ITEMS", "Pick at least one item."],
  ["SHIPMENT_DELIVERED", "This parcel was already delivered."],
  ["SHIPMENT_CANCELLED", "This parcel was cancelled."],
  ["RETURN_CLOSED", "This return is already closed."],
  ["RETURN_TOO_MANY", "That is more than was sent to the customer."],
  ["FORBIDDEN", "You don't have permission to do that."],
];
const explain = (message: string) => REASONS.find(([code]) => message.includes(code))?.[1] ?? "Could not update the order. Please try again.";

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) {
    const known = REASONS.some(([code]) => result.error!.message.includes(code));
    if (!known) logError("admin.orders", result.error);
    throw new UserFacingError(explain(result.error.message));
  }
  return result.data;
}

function done(orderId?: string) {
  if (orderId) revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/orders");
}

// ---------------------------------------------------------------- sending

const parcelSchema = z.object({
  carrier: text(80),
  tracking_number: text(80),
  tracking_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || /^https:\/\//i.test(v), "The link must start with https://"),
});

/** The link follows the courier and the number, unless one was typed by hand. */
async function trackingLink(p: z.infer<typeof parcelSchema>) {
  return shipmentTrackingUrl({ typedUrl: p.tracking_url, carrier: p.carrier, trackingNumber: p.tracking_number, couriers: (await getSetting("shipping")).couriers });
}

/** Sends some or all items of an order as one parcel. */
export async function sendItemsAction(input: {
  orderId: string;
  items: { order_item_id: string; quantity: number }[];
  parcel: z.input<typeof parcelSchema>;
  notify: boolean;
}): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const orderId = id.parse(input.orderId);
    const items = z
      .array(z.object({ order_item_id: z.uuid(), quantity: z.number().int().min(0).max(999) }))
      .max(100)
      .parse(input.items)
      .filter((i) => i.quantity > 0);
    if (items.length === 0) throw new UserFacingError("Pick at least one item to send.");
    const parcel = parcelSchema.parse(input.parcel);
    const url = await trackingLink(parcel);
    const result = must(await db.rpc("create_shipment", { p_order_id: orderId, p_items: items as unknown as Json, p_shipment: { ...parcel, tracking_url: url, provider: "manual", status: "shipped" } }));
    if (input.notify === true) after(() => notifyOrder(orderId, "order_shipped", trackingExtra({ carrier: parcel.carrier, trackingNumber: parcel.tracking_number, trackingUrl: url })));
    const pieces = items.reduce((sum, i) => sum + i.quantity, 0);
    await logAdminAction({ action: "order.sent", entityType: "order", entityId: orderId, summary: `Sent ${pluralize(pieces, "item")}${parcel.carrier ? ` with ${parcel.carrier}` : ""}` });
    done(orderId);
    return { ok: true, message: result?.fulfillment_status === "partially_shipped" ? `${pluralize(pieces, "item")} marked as sent. The rest is still to be sent.` : "Order marked as sent." };
  });
}

/** New tracking details, or the parcel moved on. */
export async function updateParcelAction(input: { shipmentId: string; parcel?: z.input<typeof parcelSchema>; status?: string; notify: boolean }): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const shipmentId = id.parse(input.shipmentId);
    const change: Record<string, string | null> = {};
    if (input.parcel) {
      const parcel = parcelSchema.parse(input.parcel);
      Object.assign(change, { carrier: parcel.carrier || null, tracking_number: parcel.tracking_number || null, tracking_url: await trackingLink(parcel) });
    }
    if (input.status) change.status = z.enum(["pending", "packed", "shipped", "in_transit", "out_for_delivery", "delivered", "returned"]).parse(input.status);
    const moved = must(await db.rpc("update_shipment", { p_shipment_id: shipmentId, p_shipment: change }));
    if (!moved) throw new UserFacingError("Could not update the parcel.");
    if (input.notify === true) {
      const { data: s } = await db.from("shipments").select("carrier, tracking_number, tracking_url").eq("id", shipmentId).single();
      const extra = s ? trackingExtra({ carrier: s.carrier, trackingNumber: s.tracking_number, trackingUrl: s.tracking_url }) : undefined;
      if (moved.order_after === "delivered" && moved.order_before !== "delivered") after(() => notifyOrder(moved.order_id, "order_delivered"));
      else if (input.parcel || ["pending", "packed"].includes(moved.was)) after(() => notifyOrder(moved.order_id, "order_shipped", extra));
    }
    await logAdminAction({ action: "order.parcel", entityType: "order", entityId: moved.order_id, summary: input.status ? `Parcel marked as ${moved.status.replace(/_/g, " ")}` : "Changed tracking details" });
    done(moved.order_id);
    return { ok: true, message: input.status ? "Parcel updated." : "Tracking details saved." };
  });
}

export async function cancelParcelAction(shipmentId: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const { data: shipment } = check(await db.from("shipments").select("order_id").eq("id", id.parse(shipmentId)).single());
    must(await db.rpc("cancel_shipment", { p_shipment_id: shipmentId }));
    await logAdminAction({ action: "order.parcel_cancel", entityType: "order", entityId: shipment!.order_id, summary: "Cancelled a parcel" });
    done(shipment!.order_id);
    return { ok: true, message: "Parcel cancelled. Its items are waiting to be sent again." };
  });
}

const STEPS = { unfulfilled: "not started", processing: "being prepared", packed: "packed", shipped: "sent", delivered: "delivered", returned: "returned" } as const;

/** Moves one or more orders to a step. Orders that can't take it (unpaid, cancelled) are left alone. */
export async function setStepAction(orderIds: string[], step: keyof typeof STEPS, notify = false): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const list = ids.parse(orderIds);
    const status = z.enum(Object.keys(STEPS) as [keyof typeof STEPS]).parse(step);
    let moved = 0;
    let reason = "";
    for (const orderId of list) {
      const { error } = await db.rpc("set_fulfillment_status", {
        p_order_id: orderId,
        p_status: status,
        p_message: status === "packed" ? "Your order is packed." : status === "delivered" ? "Your order was delivered." : status === "shipped" ? "Your order is on its way." : "",
        p_customer_visible: ["packed", "shipped", "delivered"].includes(status),
      });
      if (error) {
        reason = explain(error.message);
        continue;
      }
      moved++;
      if (notify && (status === "shipped" || status === "delivered")) after(() => notifyOrder(orderId, status === "shipped" ? "order_shipped" : "order_delivered"));
      await logAdminAction({ action: "order.step", entityType: "order", entityId: orderId, summary: `Marked as ${STEPS[status]}` });
      if (list.length === 1) done(orderId);
    }
    done();
    if (moved === 0) throw new UserFacingError(reason || "Nothing was changed.");
    if (list.length === 1) return { ok: true, message: `Order marked as ${STEPS[status]}.` };
    return { ok: true, message: `${pluralize(moved, "order")} marked as ${STEPS[status]}.${moved < list.length ? ` ${pluralize(list.length - moved, "order")} left as it was: ${reason}` : ""}` };
  });
}

/** Marks everything in the chosen orders as sent, without a tracking number. */
export async function sendWholeOrdersAction(orderIds: string[]): Promise<ActionResult> {
  return setStepAction(orderIds, "shipped", true);
}

export async function bookShiprocketAction(orderId: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    if (!isShiprocketConfigured()) throw new UserFacingError("Shiprocket isn't connected yet. See Settings, Integrations.");
    const settings = await getAllSettings();
    if (!settings.shiprocket.pickup_location) throw new UserFacingError("Add the name of your Shiprocket pickup location under Settings, Integrations first.");
    const { data: order } = check(
      await db
        .from("orders")
        .select(
          "id, order_number, created_at, customer_name, email, phone, shipping_address, payment_method, payment_status, subtotal_paise, shipping_paise, cod_fee_paise, discount_paise, total_weight_grams, status, order_items(id, title, variant_title, sku, quantity, shipped_quantity, unit_price_paise)",
        )
        .eq("id", id.parse(orderId))
        .single(),
    );
    if (order!.status !== "placed") throw new UserFacingError("Only confirmed orders can be sent.");
    const open = (order!.order_items ?? []).map((i) => ({ ...i, left: i.quantity - i.shipped_quantity })).filter((i) => i.left > 0);
    if (open.length === 0) throw new UserFacingError("Everything in this order was already sent.");
    if (order!.payment_method === "cod" && open.some((i) => i.shipped_quantity > 0)) {
      throw new UserFacingError("Part of this cash on delivery order was already sent, so the courier would collect the wrong amount. Please book this parcel in Shiprocket yourself.");
    }
    const a = order!.shipping_address as Record<string, string>;
    let booked;
    try {
      booked = await createShiprocketOrder({
        orderNumber: open.some((i) => i.shipped_quantity > 0) ? `${order!.order_number}-B` : order!.order_number,
        orderDate: order!.created_at.slice(0, 16).replace("T", " "),
        pickupLocation: settings.shiprocket.pickup_location,
        customer: { name: a.full_name || order!.customer_name, email: hasEmail(order!.email) ? order!.email : (settings.store.email ?? ""), phone: a.phone || order!.phone },
        address: { line1: a.line1 ?? "", line2: [a.line2, a.landmark].filter(Boolean).join(", "), city: a.city ?? "", state: a.state ?? "", pincode: a.pincode ?? "" },
        items: open.map((i) => ({ name: [i.title, i.variant_title].filter(Boolean).join(", "), sku: i.sku || "SKU", units: i.left, sellingPrice: i.unit_price_paise / 100 })),
        paymentMethod: order!.payment_method === "cod" && order!.payment_status === "cod_pending" ? "COD" : "Prepaid",
        subTotal: open.reduce((sum, i) => sum + i.left * i.unit_price_paise, 0) / 100,
        shippingCharges: (order!.shipping_paise + order!.cod_fee_paise) / 100,
        discount: order!.discount_paise / 100,
        weightKg: Math.max(0.1, (order!.total_weight_grams || 100) / 1000),
        dimensionsCm: { length: settings.shiprocket.default_length_cm, breadth: settings.shiprocket.default_breadth_cm, height: settings.shiprocket.default_height_cm },
      });
    } catch (e) {
      if (e instanceof ShiprocketError) throw new UserFacingError(`Shiprocket: ${e.message}`);
      throw e;
    }
    must(
      await db.rpc("create_shipment", {
        p_order_id: orderId,
        p_items: open.map((i) => ({ order_item_id: i.id, quantity: i.left })) as unknown as Json,
        p_shipment: {
          provider: "shiprocket",
          provider_order_id: String(booked.order_id),
          provider_shipment_id: String(booked.shipment_id),
          awb_code: booked.awb_code || null,
          tracking_number: booked.awb_code || null,
          carrier: booked.courier_name || null,
          status: "pending",
        },
      }),
    );
    await logAdminAction({ action: "order.shiprocket", entityType: "order", entityId: orderId, summary: "Booked a parcel with Shiprocket" });
    done(orderId);
    return { ok: true, message: "Booked with Shiprocket. Pick a courier there, then press Update tracking here." };
  });
}

export async function syncParcelAction(shipmentId: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const { data: shipment } = check(await db.from("shipments").select("id, order_id, provider_shipment_id").eq("id", id.parse(shipmentId)).single());
    if (!shipment?.provider_shipment_id) throw new UserFacingError("This parcel isn't linked to Shiprocket.");
    try {
      await syncShiprocketShipment(shipment.id);
    } catch (e) {
      if (e instanceof ShiprocketError) throw new UserFacingError(`Shiprocket: ${e.message}`);
      throw e;
    }
    done(shipment.order_id);
    return { ok: true, message: "Tracking updated from Shiprocket." };
  });
}

// ---------------------------------------------------------------- money

export async function collectCashAction(orderId: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    must(await db.rpc("mark_cod_collected", { p_order_id: id.parse(orderId) }));
    after(() => notifyOrder(orderId, "invoice"));
    await logAdminAction({ action: "order.cash_collected", entityType: "order", entityId: orderId, summary: "Cash on delivery payment received" });
    done(orderId);
    return { ok: true, message: "Payment received. The invoice is on its way to the customer." };
  });
}

/** Several cash on delivery orders at once, e.g. when the courier pays out. */
export async function collectCashForAction(orderIds: string[]): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    let taken = 0;
    const list = ids.parse(orderIds);
    for (const orderId of list) {
      const { error } = await db.rpc("mark_cod_collected", { p_order_id: orderId });
      if (error) continue;
      taken++;
      after(() => notifyOrder(orderId, "invoice"));
      await logAdminAction({ action: "order.cash_collected", entityType: "order", entityId: orderId, summary: "Cash on delivery payment received" });
    }
    done();
    if (taken === 0) throw new UserFacingError("None of these orders is waiting for a cash on delivery payment.");
    return { ok: true, message: `Payment noted for ${pluralize(taken, "order")}.${taken < list.length ? ` ${pluralize(list.length - taken, "order")} wasn't waiting for cash.` : ""}` };
  });
}

/** Staff saw the money for a "pay to our UPI ID" order in their UPI app. */
export async function confirmUpiAction(orderId: string, reference: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    id.parse(orderId);
    const ref = reference.replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9]{6,35}$/.test(ref)) throw new z.ZodError([{ code: "custom", path: ["reference"], message: "Type the UPI transaction number (UTR) from your UPI app", input: reference }]);
    const { data: order } = check(await db.from("orders").select("payment_method").eq("id", orderId).single());
    if (order!.payment_method !== "upi_manual") throw new UserFacingError("This order wasn't to be paid to your UPI ID.");
    let result: string;
    try {
      result = await confirmManualUpiPayment(orderId, ref);
    } catch (error) {
      if ((error as Error).message.includes("PAYMENT_BELONGS_TO_ANOTHER_ORDER")) throw new UserFacingError("This UPI number was already used to confirm another order.");
      throw error;
    }
    if (result === "amount_mismatch" || result === "invalid") throw new UserFacingError("This payment could not be confirmed.");
    await requireServiceDb().from("orders").update({ needs_attention: false, attention_reason: null }).eq("id", orderId);
    await logAdminAction({ action: "order.upi_confirmed", entityType: "order", entityId: orderId, summary: `Confirmed UPI payment ${ref}` });
    done(orderId);
    return { ok: true, message: result === "already_paid" ? "This order was already paid." : "Payment confirmed. The customer gets an email." };
  });
}

/** The money came another way than planned: cash at the counter, a bank transfer, their own UPI app. */
export async function markPaidAction(orderId: string, how: string, reference: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const method = z.string().trim().min(2, "Say how it was paid").max(40).parse(how);
    must(await db.rpc("mark_paid_by_staff", { p_order_id: id.parse(orderId), p_method: method, p_reference: text(40).parse(reference) }));
    revalidateStorefront();
    after(() => notifyOrder(orderId, "payment_confirmed"));
    await logAdminAction({ action: "order.marked_paid", entityType: "order", entityId: orderId, summary: `Marked as paid (${method})` });
    done(orderId);
    return { ok: true, message: "Order marked as paid." };
  });
}

export async function checkPaymentAction(orderId: string): Promise<ActionResult> {
  return runAdminAction("orders.read", async () => {
    const outcome = await reconcileOrderPayment(id.parse(orderId));
    done(orderId);
    return {
      ok: outcome !== "unknown",
      message:
        outcome === "paid" ? "Yes, this order was paid. It is updated now." : outcome === "not_paid" ? "The payment provider has no successful payment for this order." : "The payment provider isn't answering. Please try again later.",
    };
  });
}

/** A fresh private link where the customer can pay. Older links stop working. */
export async function paymentLinkAction(orderId: string, email: boolean): Promise<ActionResult<{ url: string }>> {
  return runAdminAction("orders.write", async ({ db }) => {
    const { data: order } = check(await db.from("orders").select("id, order_number, status, payment_method").eq("id", id.parse(orderId)).single());
    if (order!.status !== "pending_payment") throw new UserFacingError("This order isn't waiting for a payment.");
    const token = randomToken(32);
    check(await requireServiceDb().from("orders").update({ access_token_hash: sha256Hex(token) }).eq("id", orderId));
    const url = `${await getRequestSiteUrl()}/orders/${encodeURIComponent(order!.order_number)}?token=${encodeURIComponent(token)}`;
    if (email === true) after(() => notifyOrder(orderId, "payment_link", { url }));
    done(orderId);
    return { ok: true, message: email ? "Payment link sent by email." : null, data: { url } };
  });
}

type RefundWay = "provider" | "gift_card" | "store_credit" | "manual";

/** Sends the money back through the payment provider. */
async function refundThroughProvider(orderId: string, amountPaise: number, reason: string): Promise<{ provider: "razorpay" | "phonepe"; providerRefundId: string; status: "pending" | "processed" }> {
  const db = requireServiceDb();
  const { data: order } = await db.from("orders").select("order_number, payment_method").eq("id", orderId).single();
  const provider = order?.payment_method;
  if (!order || (provider !== "razorpay" && provider !== "phonepe")) throw new UserFacingError("This order wasn't paid online, so the money can't go back automatically.");
  const { data: payment } = await db
    .from("payments")
    .select("provider_payment_id, provider_order_id")
    .eq("order_id", orderId)
    .eq("provider", provider)
    .in("status", ["captured", "partially_refunded"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  try {
    if (provider === "razorpay") {
      if (!isRazorpayConfigured()) throw new UserFacingError("Razorpay isn't connected, so the refund can't be sent.");
      if (!payment?.provider_payment_id) throw new UserFacingError("There is no Razorpay payment for this order.");
      const refund = await createRazorpayRefund({ paymentId: payment.provider_payment_id, amountPaise, notes: { order_number: order.order_number, reason: reason.slice(0, 200) } });
      return { provider, providerRefundId: refund.id, status: refund.status === "processed" ? "processed" : "pending" };
    }
    if (!isPhonePeConfigured()) throw new UserFacingError("PhonePe isn't connected, so the refund can't be sent.");
    if (!payment?.provider_order_id) throw new UserFacingError("There is no PhonePe payment for this order.");
    const refund = await refundPhonePePayment({ merchantRefundId: `${order.order_number}-RF${Date.now().toString(36)}`, merchantOrderId: payment.provider_order_id, amountPaise });
    return { provider, providerRefundId: refund.refundId, status: refund.state === "COMPLETED" ? "processed" : "pending" };
  } catch (e) {
    if (e instanceof RazorpayError) throw new UserFacingError(`Razorpay refused the refund: ${e.message}`);
    if (e instanceof PhonePeError) throw new UserFacingError(`PhonePe refused the refund: ${e.message}`);
    throw e;
  }
}

/** What can still go back, and by which way. */
async function refundRoom(orderId: string) {
  const db = requireServiceDb();
  const [{ data: order }, { data: refunds }] = await Promise.all([
    db.from("orders").select("id, order_number, email, customer_name, payment_method, payment_status, total_paise, refunded_paise, gift_card_paise").eq("id", orderId).single(),
    db.from("refunds").select("provider, amount_paise, status").eq("order_id", orderId),
  ]);
  if (!order) throw new UserFacingError("We couldn't find that order.");
  const back = (names: string[]) => (refunds ?? []).filter((r) => names.includes(r.provider) && r.status !== "failed").reduce((sum, r) => sum + r.amount_paise, 0);
  const left = order.total_paise - order.refunded_paise;
  const online = ["razorpay", "phonepe"].includes(order.payment_method) ? Math.max(0, Math.min(left, order.total_paise - order.gift_card_paise - back(["razorpay", "phonepe"]))) : 0;
  return { order, left, online, giftCard: Math.max(0, Math.min(left, order.gift_card_paise - back(["gift_card"]))) };
}

export async function refundAction(input: { orderId: string; amount: string; way: RefundWay; reason: string; restock: boolean; returnId?: string; notify: boolean }): Promise<ActionResult<{ code: string } | undefined>> {
  return runAdminAction<{ code: string } | undefined>("orders.refund", async ({ db }) => {
    const orderId = id.parse(input.orderId);
    const way = z.enum(["provider", "gift_card", "store_credit", "manual"]).parse(input.way);
    const reason = z.string().trim().min(3, "Say why, in a few words").max(300).safeParse(input.reason);
    const amount = rupeesToPaise(String(input.amount));
    const problems: Record<string, string> = {};
    if (!reason.success) problems.reason = reason.error.issues[0]!.message;
    if (amount === null || amount <= 0) problems.amount = "Type an amount, for example 149 or 149.50";
    const room = await refundRoom(orderId);
    const most = way === "provider" ? room.online : way === "gift_card" ? room.giftCard : room.left;
    if (amount !== null && amount > most) problems.amount = `At most ${formatINR(most)} can go back this way`;
    if (Object.keys(problems).length) return { ok: false, message: "Please check the marked fields.", errors: problems };

    let recorded: { provider: string; providerRefundId?: string; status: "pending" | "processed"; card?: ReturnType<typeof newGiftCardCode> } = { provider: way, status: "processed" };
    if (way === "provider") recorded = await refundThroughProvider(orderId, amount!, reason.data!);
    if (way === "store_credit") recorded.card = newGiftCardCode();
    must(
      await db.rpc("record_refund", {
        p_order_id: orderId,
        p_provider: recorded.provider,
        p_provider_refund_id: recorded.providerRefundId ?? "",
        p_amount_paise: amount!,
        p_status: recorded.status,
        p_reason: reason.data!,
        p_restock: input.restock === true,
        p_return_id: input.returnId ? id.parse(input.returnId) : "",
        ...(recorded.card ? { p_gift_card: { code_hash: recorded.card.hash, last4: recorded.card.last4, expires_on: null } } : {}),
      }),
    );
    if (input.restock) revalidateStorefront();
    if (recorded.card) {
      const { code } = recorded.card;
      after(() => sendGiftCard({ to: room.order.email, name: room.order.customer_name, code, amountPaise: amount!, forOrder: room.order.order_number }).then(() => undefined));
    } else if (input.notify === true) after(() => notifyOrder(orderId, "refund_issued"));
    await logAdminAction({ action: "order.refund", entityType: "order", entityId: orderId, summary: `Refund ${formatINR(amount!)} (${recorded.provider.replace("_", " ")})${input.restock ? ", put back in stock" : ""}` });
    done(orderId);
    revalidatePath("/admin/orders/returns");
    const message = {
      provider: "Refund sent. The bank needs 5 to 7 working days to show it.",
      gift_card: "The money is back on the gift card.",
      store_credit: hasEmail(room.order.email) ? "Store credit created and emailed to the customer." : "Store credit created. Give the customer this code.",
      manual: "Refund noted. Remember to send the money to the customer yourself.",
    }[way];
    return { ok: true, message, data: recorded.card ? { code: recorded.card.code } : undefined };
  });
}

export async function cancelOrderAction(input: { orderId: string; reason: string; restock: boolean; refund: boolean; notify: boolean }): Promise<ActionResult> {
  return runAdminAction("orders.cancel", async ({ db, access }) => {
    const orderId = id.parse(input.orderId);
    const reason = z.string().trim().min(3, "Say why, in a few words").max(300).safeParse(input.reason);
    if (!reason.success) return { ok: false, message: "Please check the marked fields.", errors: { reason: reason.error.issues[0]!.message } };
    const answer = must(await db.rpc("admin_cancel_order", { p_order_id: orderId, p_reason: reason.data, p_restock: input.restock === true }));
    if (answer === "already_closed") throw new UserFacingError("This order was already cancelled.");
    let note = "";
    const room = await refundRoom(orderId);
    if (["paid", "partially_refunded"].includes(room.order.payment_status) && room.left > 0) {
      if (!input.refund) note = ` ${formatINR(room.left)} still has to be refunded.`;
      else if (!access.permissions.has("orders.refund")) note = ` ${formatINR(room.left)} still has to be refunded by the owner or an admin.`;
      else {
        try {
          const online = room.online > 0;
          const amount = online ? room.online : room.left;
          const sent = online ? await refundThroughProvider(orderId, amount, reason.data) : { provider: "manual", providerRefundId: "", status: "processed" as const };
          must(await db.rpc("record_refund", { p_order_id: orderId, p_provider: sent.provider, p_provider_refund_id: sent.providerRefundId, p_amount_paise: amount, p_status: sent.status, p_reason: reason.data, p_restock: false }));
          note = online ? ` ${formatINR(amount)} is on its way back to the customer.` : ` A refund of ${formatINR(amount)} is noted. Please send the money yourself.`;
        } catch (e) {
          // The order is cancelled either way; the refund can be tried again from the order page.
          note = ` The refund didn't work: ${e instanceof UserFacingError ? e.message : "please try it again from the order page."}`;
          if (!(e instanceof UserFacingError)) logError("admin.cancel_refund", e, { orderId });
        }
      }
    }
    revalidateStorefront();
    if (input.notify === true) after(() => notifyOrder(orderId, "order_cancelled"));
    await logAdminAction({ action: "order.cancel", entityType: "order", entityId: orderId, summary: `Cancelled: ${reason.data}${input.restock ? " (back in stock)" : ""}` });
    done(orderId);
    return { ok: true, message: `Order cancelled.${note}` };
  });
}

// ---------------------------------------------------------------- notes, details, messages

export async function addNoteAction(orderId: string, message: string, forCustomer: boolean): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db, user }) => {
    const note = z.string().trim().min(1, "Write something first").max(1000).parse(message);
    check(
      await db.from("order_events").insert({ order_id: id.parse(orderId), type: forCustomer ? "update" : "note", message: note, visibility: forCustomer ? "customer" : "internal", actor_id: user.id }),
      "Could not add your note.",
    );
    done(orderId);
    return { ok: true, message: forCustomer ? "Added. The customer sees it on their order page." : "Note added." };
  });
}

export async function saveOrderNotesAction(orderId: string, values: { staff_note?: string; tags?: string[] }): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const change = z
      .object({ staff_note: z.string().trim().max(3000).transform((v) => v || null), tags: z.array(z.string().trim().min(1).max(40)).max(30) })
      .partial()
      .parse(values);
    check(await db.from("orders").update(change).eq("id", id.parse(orderId)));
    done(orderId);
    return { ok: true, message: "Saved." };
  });
}

export async function solveAttentionAction(orderId: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db, user }) => {
    check(await db.from("orders").update({ needs_attention: false, attention_reason: null }).eq("id", id.parse(orderId)));
    check(await db.from("order_events").insert({ order_id: orderId, type: "note", message: "Marked the warning as solved.", visibility: "internal", actor_id: user.id }));
    done(orderId);
    return { ok: true, message: "Marked as solved." };
  });
}

/** Corrects who the order is for and where it goes. Prices stay as they were agreed. */
export async function saveOrderContactAction(input: { orderId: string; email: string; phone: string; shipping: unknown; billing: unknown | null }): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const schema = z.object({
      email: z.union([emailSchema, z.literal("")]),
      phone: phoneSchema,
      shipping: addressSchema,
      billing: addressSchema.nullable(),
    });
    const parsed = schema.parse({ email: input.email.trim(), phone: input.phone, shipping: input.shipping, billing: input.billing });
    const { data: order } = check(await db.from("orders").select("status, fulfillment_status, shipping_address, tax_breakdown, email").eq("id", id.parse(input.orderId)).single());
    const before = order!.shipping_address as Record<string, string>;
    const moved = ["line1", "line2", "city", "state", "pincode"].some((k) => (before[k] ?? "") !== ((parsed.shipping as Record<string, string | undefined>)[k] ?? ""));
    if (moved && ["shipped", "delivered", "returned"].includes(order!.fulfillment_status)) throw new UserFacingError("This order was already sent, so its address can't be changed.");
    const { tax } = await getAllSettings();
    check(
      await db
        .from("orders")
        .update({
          email: parsed.email || emailForPhone(parsed.phone),
          phone: parsed.phone,
          customer_name: parsed.shipping.full_name,
          shipping_address: { ...parsed.shipping, country: "India" } as unknown as Json,
          billing_address: { ...(parsed.billing ?? parsed.shipping), country: "India" } as unknown as Json,
          tax_breakdown: retaxForState((order!.tax_breakdown ?? {}) as TaxBreakdown, parsed.shipping.state, tax.seller_state) as unknown as Json,
        })
        .eq("id", input.orderId),
    );
    await logAdminAction({ action: "order.contact", entityType: "order", entityId: input.orderId, summary: moved ? "Changed the delivery address" : "Changed contact details" });
    done(input.orderId);
    return { ok: true, message: "Details saved." };
  });
}

export async function archiveOrdersAction(orderIds: string[], archived: boolean): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const list = ids.parse(orderIds);
    check(await db.from("orders").update({ archived_at: archived ? new Date().toISOString() : null }).in("id", list));
    await logAdminAction({ action: archived ? "order.archive" : "order.unarchive", entityType: "order", entityId: list.length === 1 ? list[0] : null, summary: `${archived ? "Archived" : "Brought back"} ${pluralize(list.length, "order")}` });
    for (const orderId of list.slice(0, 20)) done(orderId);
    done();
    return { ok: true, message: `${pluralize(list.length, "order")} ${archived ? "archived" : "brought back"}.` };
  });
}

export async function tagOrdersAction(orderIds: string[], tag: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const list = ids.parse(orderIds);
    const value = z.string().trim().min(1, "Type a tag").max(40).parse(tag);
    const { data } = check(await db.from("orders").select("id, tags").in("id", list));
    for (const o of data ?? []) {
      const tags = (o.tags as string[] | null) ?? [];
      if (!tags.some((t) => t.toLowerCase() === value.toLowerCase())) check(await db.from("orders").update({ tags: [...tags, value].slice(0, 30) }).eq("id", o.id));
    }
    done();
    return { ok: true, message: `Tag "${value}" added to ${pluralize(list.length, "order")}.` };
  });
}

const MAILS = ["order_placed", "payment_confirmed", "order_shipped", "order_delivered", "order_cancelled", "refund_issued", "invoice"] as const;

/** Sends one of the order emails again, even if that kind is switched off or went out before. */
export async function resendEmailAction(orderId: string, template: (typeof MAILS)[number]): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const name: OrderTemplate = z.enum(MAILS).parse(template);
    const { data: order } = check(await db.from("orders").select("email, payment_status").eq("id", id.parse(orderId)).single());
    if (!hasEmail(order!.email)) throw new UserFacingError("This customer has no email address.");
    if (name === "invoice" && !["paid", "partially_refunded", "refunded", "cod_collected"].includes(order!.payment_status)) throw new UserFacingError("There is an invoice once the order is paid.");
    const { data: parcel } = await db.from("shipments").select("carrier, tracking_number, tracking_url").eq("order_id", orderId).neq("status", "cancelled").order("created_at", { ascending: false }).limit(1).maybeSingle();
    const extra = name === "order_shipped" && parcel ? trackingExtra({ carrier: parcel.carrier, trackingNumber: parcel.tracking_number, trackingUrl: parcel.tracking_url }) : undefined;
    await notifyOrder(orderId, name, { ...extra, force: true });
    const { data } = await db.from("notification_log").select("status, error").eq("order_id", orderId).eq("template", name).eq("channel", "email").order("created_at", { ascending: false }).limit(1).maybeSingle();
    done(orderId);
    if (data?.status === "sent") return { ok: true, message: `Email sent to ${order!.email}.` };
    if (data?.status === "failed") return { ok: false, message: `The email could not be sent: ${data.error ?? "unknown problem"}` };
    return { ok: false, message: "Nothing was sent: email isn't connected yet, or this kind of email is switched off under Settings, Notifications." };
  });
}

// ---------------------------------------------------------------- returns

async function returnMail(returnId: string) {
  const { data } = await requireServiceDb().from("return_requests").select("id, status, reason, details, items, preferred, orders ( id, order_number, customer_name, email )").eq("id", id.parse(returnId)).single();
  const row = data as unknown as { id: string; status: string; reason: string; details: string | null; items: { title: string; quantity: number }[]; preferred: string | null; orders: { id: string; order_number: string; customer_name: string; email: string } | null } | null;
  if (!row?.orders) throw new UserFacingError("We couldn't find that return.");
  return row;
}

export async function decideReturnAction(input: { returnId: string; decision: "approved" | "declined"; reply: string; notify: boolean }): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db, user }) => {
    const decision = z.enum(["approved", "declined"]).parse(input.decision);
    const reply = text(1000).parse(input.reply);
    const r = await returnMail(input.returnId);
    if (r.status !== "requested") throw new UserFacingError("This return was already answered.");
    if (decision === "declined" && reply.length < 3) return { ok: false, message: "Please check the marked fields.", errors: { reply: "Tell the customer why" } };
    check(await db.from("return_requests").update({ status: decision, reply: reply || null, decided_by: user.id, decided_at: new Date().toISOString() }).eq("id", r.id));
    check(
      await db.from("order_events").insert({
        order_id: r.orders!.id,
        type: `return_${decision}`,
        message: decision === "approved" ? `Return approved.${reply ? ` ${reply}` : ""}` : `Return declined. ${reply}`,
        visibility: "customer",
        actor_id: user.id,
      }),
    );
    if (input.notify === true) {
      after(() =>
        notifyReturnDecision({
          orderNumber: r.orders!.order_number,
          customerName: r.orders!.customer_name,
          email: r.orders!.email,
          reason: r.reason,
          details: r.details,
          items: r.items,
          preferred: r.preferred ?? "refund",
          decision,
          reply: reply || null,
        }),
      );
    }
    await logAdminAction({ action: `return.${decision}`, entityType: "order", entityId: r.orders!.id, summary: `Return ${decision} for ${r.orders!.order_number}` });
    revalidatePath("/admin/orders/returns");
    done(r.orders!.id);
    return { ok: true, message: decision === "approved" ? "Return approved." : "Return declined." };
  });
}

export async function receiveReturnAction(input: { returnId: string; items: { order_item_id: string; quantity: number; restock: boolean }[] }): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const items = z.array(z.object({ order_item_id: z.uuid(), quantity: z.number().int().min(0).max(999), restock: z.boolean() })).max(100).parse(input.items);
    const orderId = must(await db.rpc("receive_return", { p_return_id: id.parse(input.returnId), p_items: items as unknown as Json }));
    if (items.some((i) => i.restock)) revalidateStorefront();
    await logAdminAction({ action: "return.received", entityType: "order", entityId: String(orderId), summary: `Received ${pluralize(items.reduce((s, i) => s + i.quantity, 0), "returned item")}` });
    revalidatePath("/admin/orders/returns");
    done(String(orderId));
    return { ok: true, message: "Noted what came back." };
  });
}

/** Finishes a return without a refund, for example after sending a replacement. */
export async function closeReturnAction(returnId: string): Promise<ActionResult> {
  return runAdminAction("orders.write", async ({ db }) => {
    const r = await returnMail(returnId);
    check(await db.from("return_requests").update({ status: "completed" }).eq("id", r.id));
    await logAdminAction({ action: "return.closed", entityType: "order", entityId: r.orders!.id, summary: `Closed the return for ${r.orders!.order_number}` });
    revalidatePath("/admin/orders/returns");
    done(r.orders!.id);
    return { ok: true, message: "Return closed." };
  });
}

// ---------------------------------------------------------------- abandoned checkouts

export async function remindCartAction(cartId: string): Promise<ActionResult> {
  return runAdminAction(["orders.write", "marketing.write"], async () => {
    const result = await sendCartReminder(id.parse(cartId));
    revalidatePath("/admin/orders/abandoned");
    if (result.status === "sent") {
      await logAdminAction({ action: "cart.reminder", entityType: "cart", entityId: cartId, summary: "Sent a basket reminder" });
      return { ok: true, message: "Reminder sent." };
    }
    if (result.status === "skipped" && result.error?.includes("not configured")) return { ok: false, message: "Email isn't connected yet. See Settings, Integrations." };
    return { ok: false, message: result.error ?? "The reminder could not be sent." };
  });
}
