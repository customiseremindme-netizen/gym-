"use server";

import { after } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getCatalogItems } from "@/lib/data/catalog";
import { getServiceDb } from "@/lib/db/client";
import type { Json } from "@/lib/db/database.types";
import { logError } from "@/lib/monitoring";
import { notifyReturnRequested } from "@/lib/notifications/returns";
import { getOrderForViewer, ORDER_NUMBER, orderStatusLabel, returnableItems, type StatusTone } from "@/lib/orders/view";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import { getAllSettings } from "@/lib/settings";
import { normalizeIndianPhone, toFieldErrors, type FieldErrors } from "@/lib/validation/common";
import type { FormAnswer } from "./engagement";

export type TrackedOrder = {
  orderNumber: string;
  status: { label: string; tone: StatusTone };
  fulfillment: string;
  /** False once it is cancelled, unpaid or expired. */
  moving: boolean;
  placedAt: string;
  delivery: { date: string | null; slot: string | null };
  items: { title: string; variant: string | null; quantity: number }[];
  shipments: { carrier: string | null; trackingNumber: string | null; trackingUrl: string | null; status: string }[];
  events: { message: string; at: string }[];
};

export type TrackAnswer = { ok: false; message: string | null; errors?: FieldErrors } | { ok: true; message: null; errors?: undefined; order: TrackedOrder };

const trackSchema = z.object({
  order_number: z.string().trim().toUpperCase().regex(ORDER_NUMBER, "Type the order number from your email or bill, like ORD-1001"),
  contact: z.string().trim().min(5, "Type the email or mobile number you ordered with").max(254),
});

/**
 * Finds an order for people without an account. It takes the order number AND the
 * email or mobile number used for it, and shows only where the parcel is: never the
 * address or the payment.
 */
export async function trackOrderAction(formData: FormData): Promise<TrackAnswer> {
  const parsed = trackSchema.safeParse({ order_number: formData.get("order_number"), contact: formData.get("contact") });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  if (!(await checkRateLimit("trackOrder", await getClientIp()))) return { ok: false, message: "Too many attempts. Please wait a few minutes." };
  const db = getServiceDb();
  if (!db) return { ok: false, message: "Orders can't be looked up right now. Please try again later." };

  const { data: order } = await db
    .from("orders")
    .select(
      "order_number, email, phone, status, payment_status, fulfillment_status, payment_method, delivery_date, delivery_slot, placed_at, created_at, order_items ( title, variant_title, quantity ), shipments ( carrier, tracking_number, tracking_url, status ), order_events ( message, visibility, created_at )",
    )
    .eq("order_number", parsed.data.order_number)
    .maybeSingle();
  const contact = parsed.data.contact.toLowerCase();
  const matches = !!order && (order.email.toLowerCase() === contact || (/\d/.test(contact) && order.phone === normalizeIndianPhone(contact)));
  if (!order || !matches) return { ok: false, message: "We couldn't find an order with those details. Please check both and try again." };

  return {
    ok: true,
    message: null,
    order: {
      orderNumber: order.order_number,
      status: orderStatusLabel(order),
      fulfillment: order.fulfillment_status,
      moving: order.status === "placed",
      placedAt: order.placed_at ?? order.created_at,
      delivery: { date: order.delivery_date, slot: order.delivery_slot },
      items: (order.order_items ?? []).map((i) => ({ title: i.title, variant: i.variant_title, quantity: i.quantity })),
      shipments: (order.shipments ?? []).filter((s) => s.status !== "cancelled").map((s) => ({ carrier: s.carrier, trackingNumber: s.tracking_number, trackingUrl: s.tracking_url, status: s.status })),
      events: (order.order_events ?? [])
        .filter((e) => e.visibility === "customer")
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((e) => ({ message: e.message, at: e.created_at })),
    },
  };
}

const returnSchema = z.object({
  reason: z.string().trim().min(2, "Choose a reason").max(60),
  details: z.string().trim().max(1000, "Please keep it under 1000 characters"),
  preferred: z.enum(["refund", "replacement"], { error: "Choose what you'd like" }),
  items: z.array(z.object({ order_item_id: z.uuid(), quantity: z.number().int().min(1).max(99) })).min(1, "Tick at least one item"),
});

/** A customer asks to return delivered items. Nothing moves until staff have answered. */
export async function requestReturnAction(formData: FormData): Promise<FormAnswer> {
  const orderNumber = String(formData.get("order_number") ?? "");
  const token = String(formData.get("token") ?? "") || null;
  const wanted = [...formData.keys()]
    .filter((k) => k.startsWith("item."))
    .map((k) => ({ order_item_id: k.slice(5), quantity: Number(formData.get(`quantity.${k.slice(5)}`) ?? 1) }));
  const parsed = returnSchema.safeParse({ reason: formData.get("reason") ?? "", details: formData.get("details") ?? "", preferred: formData.get("preferred") ?? "", items: wanted });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  if (!(await checkRateLimit("returnRequest", await getClientIp()))) return { ok: false, message: "That was a lot of requests. Please try again later." };

  const [order, settings, user] = await Promise.all([getOrderForViewer(orderNumber, token), getAllSettings(), getSessionUser()]);
  const db = getServiceDb();
  if (!order || !db) return { ok: false, message: "We couldn't find that order." };
  if (!settings.returns.reasons.includes(parsed.data.reason)) return { ok: false, message: null, errors: { reason: "Choose a reason" } };

  const catalog = await getCatalogItems(order.items.flatMap((i) => i.product_id ?? []));
  const perishable = new Set(catalog.filter((p) => p.perishable).map((p) => p.id));
  const allowed = new Map(returnableItems(order, settings.returns, perishable).map((r) => [r.item.id, r]));
  const items = parsed.data.items.map((i) => {
    const match = allowed.get(i.order_item_id);
    return match && i.quantity <= match.max ? { order_item_id: i.order_item_id, title: `${match.item.title}${match.item.variant_title ? ` (${match.item.variant_title})` : ""}`, quantity: i.quantity } : null;
  });
  if (items.some((i) => i === null)) return { ok: false, message: "One of these items can't be returned any more. Please write to us if something is wrong with it." };

  const { error } = await db.from("return_requests").insert({
    order_id: order.id,
    user_id: user?.id ?? null,
    reason: parsed.data.reason,
    details: parsed.data.details || null,
    preferred: parsed.data.preferred,
    items: items as unknown as Json,
  });
  if (error) {
    logError("returns.request", error, { order: order.order_number });
    return { ok: false, message: "We couldn't send your request. Please try again." };
  }
  await db.from("order_events").insert({ order_id: order.id, type: "return_requested", message: "You asked to return some items. We'll reply by email.", visibility: "customer" });
  after(() =>
    notifyReturnRequested({
      orderNumber: order.order_number,
      customerName: order.customer_name,
      email: order.email,
      reason: parsed.data.reason,
      details: parsed.data.details || null,
      preferred: parsed.data.preferred,
      items: items.flatMap((i) => (i ? [{ title: i.title, quantity: i.quantity }] : [])),
    }),
  );
  return { ok: true, message: "Your request is with us. We'll reply by email, usually within one working day." };
}
