import "server-only";
import { z } from "zod";
import { getServiceDb } from "@/lib/db/client";
import { getPublicSettings } from "@/lib/settings";
import { logError } from "@/lib/monitoring";
import { addressSchema, emailSchema, phoneSchema } from "@/lib/validation/common";
import { normalizeCode } from "./discounts";
import { computeQuote } from "./pricing";
import { CHECKOUT_METHODS, type DiscountRow, type PaymentMethod, type Quote, type QuoteLine, type ShippingZone } from "./types";

export const checkoutSchema = z
  .object({
    email: emailSchema,
    phone: phoneSchema,
    shipping: addressSchema,
    billing_same: z.boolean(),
    billing: addressSchema.optional(),
    payment_method: z.enum(CHECKOUT_METHODS),
    gift_card_code: z
      .string()
      .trim()
      .max(40)
      .optional()
      .transform((v) => v || undefined),
    delivery_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    delivery_slot: z
      .string()
      .trim()
      .max(60)
      .optional()
      .transform((v) => v || undefined),
    customer_note: z
      .string()
      .trim()
      .max(500, "Keep the note under 500 characters")
      .optional()
      .transform((v) => v || undefined),
    terms: z.literal(true, { error: "Please accept the terms and policies to continue" }),
    marketing_consent: z.boolean(),
    whatsapp_updates: z.boolean().optional(),
    save_address: z.boolean(),
    recovery_consent: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.billing_same && !value.billing) {
      ctx.addIssue({ code: "custom", path: ["billing", "line1"], message: "Enter your billing address" });
    }
  });

export type CheckoutInput = z.infer<typeof checkoutSchema>;

const DISCOUNT_COLUMNS =
  "id, title, method, code, type, value, max_discount_paise, applies_to, target_ids, min_subtotal_paise, min_quantity, buy_quantity, get_quantity, get_percent, eligibility, customer_tags, usage_limit, per_customer_limit, starts_at, ends_at, is_active";

export async function loadDiscountByCode(code: string | null | undefined): Promise<DiscountRow | null> {
  if (!code) return null;
  const db = getServiceDb();
  if (!db) return null;
  const { data, error } = await db.from("discounts").select(DISCOUNT_COLUMNS).eq("method", "code").eq("code", normalizeCode(code)).maybeSingle();
  if (error) logError("discount.load", error);
  return data ?? null;
}

async function loadAutomaticDiscounts(): Promise<DiscountRow[]> {
  const db = getServiceDb();
  if (!db) return [];
  const { data, error } = await db.from("discounts").select(DISCOUNT_COLUMNS).eq("method", "automatic").eq("is_active", true);
  if (error) logError("discount.automatic", error);
  return data ?? [];
}

type Customer = { email?: string | null; userId?: string | null };

/** Usage-limit checks that need the database (dates and minimums are checked in pricing). */
export async function discountBlockReason(discount: DiscountRow, customer: Customer): Promise<string | null> {
  const db = getServiceDb();
  if (!db) return null;
  if (discount.usage_limit !== null) {
    const { count } = await db.from("discount_usages").select("id", { count: "exact", head: true }).eq("discount_id", discount.id).in("status", ["reserved", "used"]);
    if ((count ?? 0) >= discount.usage_limit) return "This offer has been fully used.";
  }
  if (discount.per_customer_limit !== null && (customer.email || customer.userId)) {
    const used = new Set<string>();
    const filters: ["email" | "user_id", string][] = [];
    if (customer.email) filters.push(["email", customer.email]);
    if (customer.userId) filters.push(["user_id", customer.userId]);
    for (const [column, value] of filters) {
      const { data } = await db.from("discount_usages").select("id").eq("discount_id", discount.id).in("status", ["reserved", "used"]).eq(column, value);
      (data ?? []).forEach((row) => used.add(row.id));
    }
    if (used.size >= discount.per_customer_limit) return "You have already used this offer.";
  }
  return null;
}

/** Tags the owner gave this customer, and whether they have ordered before (null = we don't know them yet). */
async function loadCustomerContext(customer: Customer, needed: { tags: boolean; first: boolean }): Promise<{ customerTags: string[]; isFirstOrder: boolean | null }> {
  const db = getServiceDb();
  const out = { customerTags: [] as string[], isFirstOrder: null as boolean | null };
  if (!db || (!customer.email && !customer.userId)) return out;
  let email = customer.email ?? null;
  if (!email && customer.userId) {
    const { data } = await db.from("profiles").select("email").eq("id", customer.userId).maybeSingle();
    email = data?.email ?? null;
  }
  if (needed.tags && email) {
    const { data } = await db.from("customers_meta").select("tags").eq("email", email.toLowerCase()).maybeSingle();
    out.customerTags = data?.tags ?? [];
  }
  if (needed.first) {
    out.isFirstOrder = true;
    const filters: ["email" | "user_id", string][] = [];
    if (email) filters.push(["email", email.toLowerCase()]);
    if (customer.userId) filters.push(["user_id", customer.userId]);
    for (const [column, value] of filters) {
      const { count } = await db.from("orders").select("id", { count: "exact", head: true }).eq("status", "placed").eq(column, value);
      if ((count ?? 0) > 0) out.isFirstOrder = false;
    }
  }
  return out;
}

export async function loadActiveZones(): Promise<ShippingZone[]> {
  const db = getServiceDb();
  if (!db) return [];
  const { data, error } = await db
    .from("shipping_zones")
    .select(
      "id, name, is_active, sort_order, match_type, states, pincode_prefixes, rate_type, flat_rate_paise, base_weight_grams, base_rate_paise, additional_weight_step_grams, additional_rate_paise, free_shipping_threshold_paise, cod_available, allow_perishable, delivery_slots, delivery_estimate",
    )
    .eq("is_active", true);
  if (error) logError("shipping.zones", error);
  return data ?? [];
}

/** Builds a quote from LIVE database prices — never from browser-supplied totals. */
export async function quoteLines(input: {
  lines: QuoteLine[];
  code: string | null;
  destination: { pincode?: string; state?: string } | null;
  paymentMethod: PaymentMethod;
  giftCard?: { id: string; last4: string; balancePaise: number } | null;
  email?: string | null;
  userId?: string | null;
}): Promise<Quote> {
  const customer = { email: input.email, userId: input.userId };
  const [settings, zones, code, automatic] = await Promise.all([getPublicSettings(), loadActiveZones(), loadDiscountByCode(input.code), loadAutomaticDiscounts()]);
  const offers = code ? [code, ...automatic] : automatic;
  const [codeProblem, context, usable] = await Promise.all([
    code ? discountBlockReason(code, customer) : null,
    loadCustomerContext(customer, { tags: offers.some((d) => d.eligibility === "tags"), first: offers.some((d) => d.eligibility === "first_order") }),
    Promise.all(automatic.map(async (d) => ((d.usage_limit === null && d.per_customer_limit === null) || !(await discountBlockReason(d, customer)) ? d : null))),
  ]);
  return computeQuote({
    lines: input.lines,
    discounts: {
      code,
      codeBlockedReason: input.code && !code ? "We couldn't find that code." : codeProblem,
      automatic: usable.filter((d): d is DiscountRow => d !== null),
    },
    customer: context,
    giftCard: input.giftCard ?? null,
    zones,
    checkout: settings.checkout,
    shipping: {
      enabled: settings.shipping.enabled,
      blocked_pincodes: settings.shipping.blocked_pincodes,
      packaging_weight_grams: settings.shipping.packaging_weight_grams,
    },
    tax: settings.tax,
    destination: input.destination,
    paymentMethod: input.paymentMethod,
    now: new Date(),
  });
}

/** Turns database exceptions from create_order into customer-friendly messages. */
export function describeOrderError(message: string): string {
  if (message.includes("INSUFFICIENT_STOCK")) return "One of your items just sold out. Please check your basket.";
  if (message.includes("PRICE_CHANGED")) return "A price in your basket has just changed. Please check your order and try again.";
  if (message.includes("UNAVAILABLE")) return "One of your items is no longer available. Please check your basket.";
  if (message.includes("DISCOUNT_LIMIT_REACHED")) return "This offer has just been fully used. Please remove the code to continue.";
  if (message.includes("DISCOUNT_CUSTOMER_LIMIT")) return "You have already used this offer. Please remove the code to continue.";
  if (message.includes("DISCOUNT_FIRST_ORDER_ONLY")) return "This offer is for first orders only. Please remove the code to continue.";
  if (message.includes("DISCOUNT_INVALID")) return "This offer has ended. Please remove the code to continue.";
  if (message.includes("GIFT_CARD")) return "This gift card can't cover the amount any more. Please add it again.";
  if (message.includes("TOTAL_MISMATCH")) return "Your order total changed while checking out. Please try again.";
  if (message.includes("EMPTY_CART")) return "Your basket is empty.";
  return "We couldn't place your order. Please try again in a moment.";
}

/**
 * Releases stock held by unpaid orders whose payment window has expired.
 * Runs on a schedule and opportunistically before checkout, so abandoned
 * payments never block other customers for long.
 */
export async function releaseExpiredReservations(limit = 25): Promise<{ released: number; paid: number }> {
  const db = getServiceDb();
  if (!db) return { released: 0, paid: 0 };
  const { data: expired } = await db
    .from("orders")
    .select("id, order_number")
    .eq("status", "pending_payment")
    .lt("reservation_expires_at", new Date().toISOString())
    .limit(limit);
  let released = 0;
  let paid = 0;
  for (const order of expired ?? []) {
    // Before releasing, make sure the payment didn't actually succeed.
    const { reconcileOrderPayment } = await import("./payments");
    const outcome = await reconcileOrderPayment(order.id);
    if (outcome === "paid") {
      paid++;
      continue;
    }
    if (outcome === "unknown") continue; // The payment provider didn't answer — try again later.
    const { data } = await db.rpc("release_order", {
      p_order_id: order.id,
      p_new_status: "expired",
      p_reason: "Payment not completed within the reservation window",
    });
    if (data) released++;
  }
  return { released, paid };
}
