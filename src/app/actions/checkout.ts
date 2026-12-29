"use server";

import { cookies } from "next/headers";
import { after } from "next/server";
import { trackVisit } from "@/lib/analytics/visits";
import { getSessionUser } from "@/lib/auth/session";
import { revalidateStorefront } from "@/lib/cache";
import { loadCartLines, resolveCart, saveCartContact } from "@/lib/commerce/cart";
import { checkoutSchema, describeOrderError, quoteLines, releaseExpiredReservations, type CheckoutInput } from "@/lib/commerce/checkout";
import { isOfferedSlot } from "@/lib/commerce/delivery-slots";
import { findGiftCard, type GiftCard } from "@/lib/commerce/gift-cards";
import { availablePaymentMethods } from "@/lib/commerce/payment-methods";
import { reconcileOrderPayment } from "@/lib/commerce/payments";
import { CHECKOUT_METHODS, type CheckoutMethod, type Quote } from "@/lib/commerce/types";
import { getServiceDb, getUserDb } from "@/lib/db/client";
import type { Json } from "@/lib/db/database.types";
import { getPhonePeEnv, getRazorpayEnv } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { logError } from "@/lib/monitoring";
import { notifyOrder } from "@/lib/notifications/order-notifications";
import { ORDER_NUMBER } from "@/lib/orders/view";
import { createPhonePePayment, newMerchantOrderId, PAY_RETURN_PATH, payReturnCookie } from "@/lib/payments/phonepe";
import { createRazorpayOrder } from "@/lib/payments/razorpay";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import { randomToken, safeEqual, sha256Hex } from "@/lib/security/tokens";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { emailSchema, pincodeSchema, stateSchema, toFieldErrors, type FieldErrors } from "@/lib/validation/common";

export type QuoteSummary = Pick<
  Quote,
  | "itemCount"
  | "subtotalPaise"
  | "mrpTotalPaise"
  | "discountPaise"
  | "discounts"
  | "codeError"
  | "shipping"
  | "shippingPaise"
  | "codAvailable"
  | "codFeePaise"
  | "taxPaise"
  | "taxBreakdown"
  | "totalPaise"
  | "duePaise"
  | "errors"
  | "canCheckout"
> & {
  code: string | null;
  giftCard: { last4: string; usedPaise: number; leftPaise: number } | null;
  giftCardError: string | null;
};

const summarize = (quote: Quote, code: string | null, giftCardError: string | null): QuoteSummary => ({
  itemCount: quote.itemCount,
  subtotalPaise: quote.subtotalPaise,
  mrpTotalPaise: quote.mrpTotalPaise,
  discountPaise: quote.discountPaise,
  discounts: quote.discounts,
  codeError: quote.codeError,
  shipping: quote.shipping,
  shippingPaise: quote.shippingPaise,
  codAvailable: quote.codAvailable,
  codFeePaise: quote.codFeePaise,
  taxPaise: quote.taxPaise,
  taxBreakdown: quote.taxBreakdown,
  totalPaise: quote.totalPaise,
  duePaise: quote.duePaise,
  errors: quote.errors,
  canCheckout: quote.canCheckout,
  code,
  giftCard: quote.giftCard ? { last4: quote.giftCard.last4, usedPaise: quote.giftCard.usedPaise, leftPaise: quote.giftCard.balancePaise - quote.giftCard.usedPaise } : null,
  giftCardError,
});

async function readGiftCard(code: string | null | undefined): Promise<{ card: GiftCard | null; error: string | null }> {
  if (!code?.trim()) return { card: null, error: null };
  const found = await findGiftCard(code);
  if ("card" in found) return { card: found.card, error: null };
  // Wrong numbers are counted, so trying many of them gets nowhere.
  const allowed = await checkRateLimit("giftCard", await getClientIp());
  return { card: null, error: allowed ? found.error : "Too many tries. Please wait a few minutes." };
}

/** What the order costs right now. Always worked out on the server from live prices. */
export async function quoteCheckoutAction(input: { pincode: string; state: string; paymentMethod: CheckoutMethod; email?: string; giftCardCode?: string }): Promise<QuoteSummary | null> {
  if (!(await checkRateLimit("cart", await getClientIp()))) return null;
  const cart = await resolveCart({ create: false });
  if (!cart) return null;
  const pincode = pincodeSchema.safeParse(input.pincode);
  const state = stateSchema.safeParse(input.state);
  const email = emailSchema.safeParse(input.email ?? "");
  const [user, lines, gift] = await Promise.all([getSessionUser(), loadCartLines(cart.id), readGiftCard(String(input.giftCardCode ?? "").slice(0, 40))]);
  const quote = await quoteLines({
    lines,
    code: cart.discount_code,
    destination: pincode.success ? { pincode: pincode.data, state: state.success ? state.data : undefined } : null,
    paymentMethod: CHECKOUT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : "cod",
    giftCard: gift.card,
    email: email.success ? email.data : (user?.email ?? null),
    userId: user?.id ?? null,
  });
  return summarize(quote, cart.discount_code, gift.error);
}

/** Everything Razorpay's payment window needs. */
export type RazorpayPayment = {
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  name: string;
  description: string;
  color: string;
  prefill: { name: string; email: string; contact: string };
  orderNumber: string;
  token: string;
};

export type PaymentStep =
  /** The order is placed: show it. */
  | { ok: true; next: "order"; href: string }
  /** Pay in Razorpay's window on this page. */
  | { ok: true; next: "razorpay"; payment: RazorpayPayment }
  /** Pay on the provider's own page (PhonePe). */
  | { ok: true; next: "leave"; url: string };

export type PlaceOrderResult = PaymentStep | { ok: false; message: string | null; errors?: FieldErrors };

const orderHref = (number: string, token: string) => `/orders/${number}${token ? `?token=${encodeURIComponent(token)}` : ""}`;

type Payable = { id: string; order_number: string; duePaise: number; customer_name: string; email: string; phone: string };

/** Starts a PhonePe payment attempt for an order that is waiting for payment. */
async function startPhonePe(order: Payable, token: string, minutes: number): Promise<PaymentStep> {
  const merchantOrderId = newMerchantOrderId(order.order_number);
  const site = await getRequestSiteUrl();
  const payment = await createPhonePePayment({
    merchantOrderId,
    amountPaise: order.duePaise,
    orderNumber: order.order_number,
    redirectUrl: `${site}${PAY_RETURN_PATH}/return?order=${encodeURIComponent(order.order_number)}&m=${encodeURIComponent(merchantOrderId)}`,
    expireAfterSeconds: minutes * 60,
  });
  const { error } = await getServiceDb()!.rpc("attach_provider_order", {
    p_order_id: order.id,
    p_provider: "phonepe",
    p_provider_order_id: merchantOrderId,
    p_amount_paise: order.duePaise,
  });
  if (error) throw error;
  if (token) {
    // The private order link waits here for the customer's return. It is never sent to PhonePe.
    (await cookies()).set(payReturnCookie(order.order_number), token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production" && process.env.ALLOW_TEST_OVERRIDES !== "1",
      path: PAY_RETURN_PATH,
      maxAge: 2 * 60 * 60,
    });
  }
  return { ok: true, next: "leave", url: payment.redirectUrl };
}

async function razorpayWindow(order: Payable, token: string, razorpayOrderId: string): Promise<PaymentStep> {
  const settings = await getAllSettings();
  return {
    ok: true,
    next: "razorpay",
    payment: {
      keyId: getRazorpayEnv()!.keyId,
      razorpayOrderId,
      amountPaise: order.duePaise,
      name: settings.store.name,
      description: `Order ${order.order_number}`,
      color: settings.theme.leaf,
      prefill: { name: order.customer_name, email: order.email, contact: order.phone },
      orderNumber: order.order_number,
      token,
    },
  };
}

async function startRazorpay(order: Payable, token: string): Promise<PaymentStep> {
  const created = await createRazorpayOrder({ amountPaise: order.duePaise, receipt: order.order_number, notes: { order_id: order.id, order_number: order.order_number } });
  const { error } = await getServiceDb()!.rpc("attach_provider_order", { p_order_id: order.id, p_provider_order_id: created.id, p_amount_paise: created.amount });
  if (error) throw error;
  return razorpayWindow(order, token, created.id);
}

export async function placeOrderAction(payload: unknown): Promise<PlaceOrderResult> {
  const parsed = checkoutSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, message: "Please check the fields marked in red.", errors: toFieldErrors(parsed.error) };
  const input = parsed.data;

  if (!(await checkRateLimit("checkout", await getClientIp()))) return { ok: false, message: "Too many attempts. Please wait a few minutes and try again." };
  const db = getServiceDb();
  if (!db) return { ok: false, message: "The shop isn't connected to its database yet. Please try again later." };

  const [user, settings] = await Promise.all([getSessionUser(), getAllSettings()]);
  if (settings.maintenance.enabled) return { ok: false, message: "The shop is closed for maintenance right now. Please try again a little later." };
  if (!user && !settings.checkout.guest_checkout_enabled) return { ok: false, message: "Please sign in to place an order." };
  if (!(await availablePaymentMethods(settings)).includes(input.payment_method)) {
    return { ok: false, message: "This way of paying isn't available right now. Please choose another one." };
  }

  // Packs held by payments nobody finished go back on the shelf before we check what is left.
  await releaseExpiredReservations(5).catch((e) => logError("checkout.release", e));

  const cart = await resolveCart({ create: false });
  const lines = cart ? await loadCartLines(cart.id) : [];
  if (!cart || lines.length === 0) return { ok: false, message: "Your basket is empty." };

  const gift = await readGiftCard(input.gift_card_code);
  if (gift.error) return { ok: false, message: gift.error, errors: { gift_card_code: gift.error } };

  const quote = await quoteLines({
    lines,
    code: cart.discount_code,
    destination: { pincode: input.shipping.pincode, state: input.shipping.state },
    paymentMethod: input.payment_method,
    giftCard: gift.card,
    email: input.email,
    userId: user?.id ?? null,
  });
  if (cart.discount_code && quote.codeError) return { ok: false, message: `${quote.codeError} Please remove the code to continue.` };
  if (!quote.canCheckout || quote.shipping.status !== "ok") return { ok: false, message: quote.errors[0] ?? "Your order can't be placed yet." };

  // Where we deliver by day and time, the customer picks one we really have.
  const slots = quote.shipping.slotsOffered && settings.delivery.slots.length > 0;
  if (slots && !isOfferedSlot(settings.delivery, new Date(), input.delivery_date ?? "", input.delivery_slot ?? "")) {
    return { ok: false, message: "Please pick a delivery day and time.", errors: { delivery_slot: input.delivery_date ? "That time has just closed. Please pick another." : "Pick a day and time" } };
  }

  if (input.recovery_consent !== undefined) {
    await saveCartContact({ email: input.email, name: input.shipping.full_name, phone: input.phone, consent: input.recovery_consent });
  }

  const token = randomToken(32);
  const { data: created, error } = await db.rpc("create_order", {
    p_order: {
      user_id: user?.id ?? "",
      cart_id: cart.id,
      email: input.email,
      phone: input.phone,
      customer_name: input.shipping.full_name,
      shipping_address: { ...input.shipping, country: "India" },
      billing_address: { ...(input.billing_same ? input.shipping : input.billing!), country: "India" },
      payment_method: input.payment_method,
      subtotal_paise: quote.subtotalPaise,
      discount_paise: quote.discountPaise,
      shipping_paise: quote.shippingPaise,
      cod_fee_paise: quote.codFeePaise,
      tax_paise: quote.taxPaise,
      prices_include_tax: settings.tax.prices_include_tax,
      tax_breakdown: quote.taxBreakdown,
      total_paise: quote.totalPaise,
      discounts: quote.discounts.map((d) => ({ id: d.id, title: d.title, code: d.code, type: d.type, amount_paise: d.amountPaise })),
      discount_code: quote.discounts.find((d) => d.code)?.code ?? "",
      gift_card_id: quote.giftCard?.id ?? "",
      gift_card_paise: quote.giftCard?.usedPaise ?? 0,
      shipping_zone_id: quote.shipping.zoneId,
      shipping_method: quote.shipping.zoneName,
      delivery_date: slots ? input.delivery_date! : "",
      delivery_slot: slots ? input.delivery_slot! : "",
      customer_note: input.customer_note ?? "",
      access_token_hash: sha256Hex(token),
      reservation_minutes: input.payment_method === "upi_manual" ? settings.checkout.upi_hold_hours * 60 : settings.checkout.reservation_minutes,
      marketing_consent: input.marketing_consent,
      whatsapp_updates: input.whatsapp_updates === true,
      terms_accepted: input.terms,
      order_prefix: settings.store.order_prefix,
    } as unknown as Json,
    p_items: quote.lines.map((l) => ({ variant_id: l.variantId, quantity: l.quantity, unit_price_paise: l.unitPricePaise, discount_paise: l.discountPaise })) as unknown as Json,
  });
  if (error || !created) {
    logError("checkout.create_order", error);
    return { ok: false, message: describeOrderError(error?.message ?? "") };
  }
  revalidateStorefront();

  // Nothing here may hold the order up.
  await Promise.allSettled([
    user ? saveCustomerDetails(user.id, input) : null,
    input.marketing_consent ? subscribeFromCheckout(input.email, settings.newsletter.consent_text) : null,
  ]);
  after(() => trackVisit("order", { path: "/checkout" }));

  const waitsForUs = created.status !== "pending_payment" || created.payment_method === "upi_manual";
  if (waitsForUs) {
    after(async () => {
      await notifyOrder(created.order_id, "order_placed");
      await notifyOrder(created.order_id, "admin_new_order");
    });
    return { ok: true, next: "order", href: `${orderHref(created.order_number, token)}&new=1` };
  }

  const order: Payable = {
    id: created.order_id,
    order_number: created.order_number,
    duePaise: created.due_paise,
    customer_name: input.shipping.full_name,
    email: input.email,
    phone: input.phone,
  };
  try {
    return input.payment_method === "phonepe" ? await startPhonePe(order, token, settings.checkout.reservation_minutes) : await startRazorpay(order, token);
  } catch (e) {
    logError("checkout.start_payment", e, { order: order.order_number, method: input.payment_method });
    await db.rpc("release_order", { p_order_id: order.id, p_new_status: "cancelled", p_reason: "Payment could not be started" });
    revalidateStorefront();
    return { ok: false, message: "We couldn't start the payment. You have not been charged. Please try again or choose another way to pay." };
  }
}

async function saveCustomerDetails(userId: string, input: CheckoutInput) {
  const db = await getUserDb();
  if (!db) return;
  const { data: profile } = await db.from("profiles").select("full_name, phone").eq("id", userId).maybeSingle();
  if (profile && (!profile.full_name || !profile.phone)) {
    await db
      .from("profiles")
      .update({ full_name: profile.full_name || input.shipping.full_name, phone: profile.phone || input.phone })
      .eq("id", userId);
  }
  if (!input.save_address) return;
  const a = input.shipping;
  const { data: existing } = await db.from("addresses").select("id, line1, pincode").eq("user_id", userId);
  if ((existing ?? []).some((e) => e.line1 === a.line1 && e.pincode === a.pincode)) return;
  await db.from("addresses").insert({
    user_id: userId,
    full_name: a.full_name,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2 ?? null,
    landmark: a.landmark ?? null,
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    is_default: (existing ?? []).length === 0,
  });
}

async function subscribeFromCheckout(email: string, consentText: string) {
  const db = getServiceDb();
  if (!db) return;
  const { data: existing } = await db.from("subscribers").select("id, status").eq("email", email).maybeSingle();
  if (existing?.status === "subscribed") return;
  const record = { email, status: "subscribed", consent_text: consentText, consent_at: new Date().toISOString(), source: "checkout", unsubscribed_at: null };
  if (existing) await db.from("subscribers").update(record).eq("id", existing.id);
  else await db.from("subscribers").insert({ ...record, unsubscribe_token: randomToken(24) });
}

/** An order that its owner, or whoever holds the private link, may act on. */
async function ownOrder(orderNumber: string, token: string | null) {
  const db = getServiceDb();
  if (!db || !ORDER_NUMBER.test(orderNumber)) return null;
  const { data: order } = await db
    .from("orders")
    .select("id, order_number, user_id, status, payment_method, payment_reference, total_paise, gift_card_paise, access_token_hash, customer_name, email, phone, reservation_expires_at")
    .eq("order_number", orderNumber)
    .maybeSingle();
  if (!order) return null;
  const user = await getSessionUser();
  const allowed = (!!user && order.user_id === user.id) || (!!token && safeEqual(sha256Hex(token), order.access_token_hash));
  return allowed ? { ...order, duePaise: order.total_paise - order.gift_card_paise } : null;
}

const NOT_FOUND = { ok: false as const, message: "We couldn't find that order." };
const WAIT = { ok: false as const, message: "Too many attempts. Please wait a moment." };

/** Opens the payment again for an order that is still waiting for it. */
export async function resumePaymentAction(orderNumber: string, token: string | null): Promise<PlaceOrderResult> {
  if (!(await checkRateLimit("paymentVerify", await getClientIp()))) return WAIT;
  const order = await ownOrder(orderNumber, token);
  if (!order) return NOT_FOUND;
  if (order.status !== "pending_payment") return { ok: false, message: "This order is no longer waiting for payment." };
  if (order.reservation_expires_at && new Date(order.reservation_expires_at) < new Date()) {
    return { ok: false, message: "The time to pay for this order has run out. Your basket is still there, so you can order again." };
  }
  const settings = await getAllSettings();
  try {
    if (order.payment_method === "phonepe" && getPhonePeEnv()) return await startPhonePe(order, token ?? "", settings.checkout.reservation_minutes);
    if (order.payment_method === "razorpay" && getRazorpayEnv()) {
      const { data: attempt } = await getServiceDb()!
        .from("payments")
        .select("provider_order_id")
        .eq("order_id", order.id)
        .eq("provider", "razorpay")
        .not("provider_order_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return attempt?.provider_order_id ? await razorpayWindow(order, token ?? "", attempt.provider_order_id) : await startRazorpay(order, token ?? "");
    }
  } catch (e) {
    logError("checkout.resume", e, { order: order.order_number });
    return { ok: false, message: "We couldn't start the payment. Please try again in a moment." };
  }
  return { ok: false, message: "This order can't be paid online right now. Please contact us." };
}

/** The customer changed their mind before paying: the packs go back on the shelf at once. */
export async function cancelPendingOrderAction(orderNumber: string, token: string | null): Promise<{ ok: boolean; message: string }> {
  if (!(await checkRateLimit("paymentVerify", await getClientIp()))) return WAIT;
  const order = await ownOrder(orderNumber, token);
  if (!order) return NOT_FOUND;
  if (order.status !== "pending_payment") return { ok: false, message: "This order can no longer be cancelled here." };
  if (order.payment_reference) return { ok: false, message: "You told us you paid by UPI, so we're checking your payment. Please contact us if you want to cancel." };
  // They may have paid after all.
  if ((await reconcileOrderPayment(order.id)) === "paid") return { ok: false, message: "Your payment went through, so your order is confirmed." };
  await getServiceDb()!.rpc("release_order", { p_order_id: order.id, p_new_status: "cancelled", p_reason: "Cancelled by the customer before payment" });
  revalidateStorefront();
  return { ok: true, message: "Your order is cancelled. You have not been charged, and your basket is still there." };
}

/**
 * After paying to the shop's UPI ID, the customer types the transaction number their
 * app shows. The order is then held until staff have checked it. It does NOT count as paid yet.
 */
export async function submitUpiReferenceAction(orderNumber: string, token: string | null, reference: string): Promise<{ ok: boolean; message: string }> {
  if (!(await checkRateLimit("paymentVerify", await getClientIp()))) return WAIT;
  const ref = String(reference).replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9]{6,35}$/.test(ref)) return { ok: false, message: "Type the UPI transaction ID (UTR) exactly as your app shows it. It usually has 12 digits." };
  const order = await ownOrder(orderNumber, token);
  if (!order || order.payment_method !== "upi_manual") return NOT_FOUND;
  if (order.status !== "pending_payment") return { ok: false, message: "This order is no longer waiting for payment." };
  const db = getServiceDb()!;
  const { error } = await db
    .from("orders")
    .update({
      payment_reference: ref,
      // The packs stay with this customer until staff have checked the payment.
      reservation_expires_at: null,
      needs_attention: true,
      attention_reason: `Customer says they paid ${formatINR(order.duePaise)} by UPI (reference ${ref}). Check your UPI app, then confirm or cancel.`,
    })
    .eq("id", order.id)
    .eq("status", "pending_payment");
  if (error) {
    logError("checkout.upi_reference", error);
    return { ok: false, message: "We couldn't save that. Please try again." };
  }
  await db.from("order_events").insert({
    order_id: order.id,
    type: "upi_reference",
    message: `UPI payment reference ${ref} received. We'll confirm your order once we've checked the payment.`,
    visibility: "customer",
  });
  return { ok: true, message: "Thank you. We'll confirm your order as soon as we've checked the payment, usually within a few hours." };
}

/** Remembers an unfinished checkout, only if the customer asked for a reminder. */
export async function rememberCheckoutAction(input: { email: string; name?: string; phone?: string; consent: boolean }): Promise<void> {
  if (!(await checkRateLimit("cart", await getClientIp()))) return;
  // Unticked: what was kept is removed again.
  if (input.consent !== true) return saveCartContact({ email: "", consent: false });
  const email = emailSchema.safeParse(input.email);
  if (!email.success) return;
  await saveCartContact({ email: email.data, name: String(input.name ?? "").slice(0, 120) || null, phone: String(input.phone ?? "").slice(0, 15) || null, consent: true });
}
