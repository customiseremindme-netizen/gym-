"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import type { PickAddress } from "@/lib/admin/pick-types";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import { loadVariantLines } from "@/lib/commerce/cart";
import { describeOrderError, loadActiveZones, releaseExpiredReservations } from "@/lib/commerce/checkout";
import { availablePaymentMethods } from "@/lib/commerce/payment-methods";
import { computeStaffQuote, type StaffDiscount, type StaffQuote } from "@/lib/commerce/staff-quote";
import { requireServiceDb } from "@/lib/db/client";
import { rupeesToPaise } from "@/lib/money";
import { logError } from "@/lib/monitoring";
import { notifyOrder } from "@/lib/notifications/order-notifications";
import { whyNoMail } from "@/lib/notifications/reach";
import { emailForPhone, hasEmail } from "@/lib/orders/contact";
import { randomToken, sha256Hex } from "@/lib/security/tokens";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { addressSchema, emailSchema, phoneSchema, stateSchema } from "@/lib/validation/common";

const money = (message: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      const paise = v === "" ? 0 : rupeesToPaise(v);
      if (paise === null) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return paise;
    });

const basketSchema = z.object({
  items: z
    .array(z.object({ variant_id: z.uuid(), quantity: z.number().int("Whole packs only").min(1, "At least 1").max(999, "At most 999") }))
    .min(1, "Add at least one product")
    .max(100, "An order can have at most 100 different packs"),
  discount: z
    .object({ kind: z.enum(["amount", "percent"]), value: z.string().trim(), title: z.string().trim().max(60) })
    .nullable()
    .transform((d, ctx): StaffDiscount | null => {
      if (!d || d.value === "") return null;
      if (d.kind === "percent") {
        const n = Number(d.value.replace("%", ""));
        if (!(n > 0 && n <= 100)) {
          ctx.addIssue({ code: "custom", path: ["value"], message: "Type a percentage from 1 to 100" });
          return z.NEVER;
        }
        return { kind: "percent", value: n, title: d.title };
      }
      const paise = rupeesToPaise(d.value);
      if (paise === null) {
        ctx.addIssue({ code: "custom", path: ["value"], message: "Type an amount, for example 50" });
        return z.NEVER;
      }
      return paise > 0 ? { kind: "amount", value: paise, title: d.title } : null;
    }),
  delivery: z.object({ kind: z.enum(["area", "custom"]), title: z.string().trim().max(60), amount: money("Type an amount, for example 40") }),
  payment: z.enum(["link", "paid", "cod"]),
  cod_fee: z.boolean(),
});

const orderSchema = basketSchema.extend({
  email: z.union([z.literal(""), emailSchema]),
  shipping: addressSchema,
  billing: addressSchema.nullable(),
  delivery_date: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
  delivery_slot: z.string().trim().max(60),
  customer_note: z.string().trim().max(500),
  staff_note: z.string().trim().max(3000),
  tags: z.array(z.string().trim().min(1).max(40)).max(30),
  /** Which online way to pay the payment link offers. */
  online: z.enum(["razorpay", "phonepe", "upi_manual"]).nullable(),
  /** How the money came, when it is paid already. */
  paid_by: z.string().trim().max(40),
  reference: z.string().trim().max(40),
  hold_hours: z.number().int().min(1).max(72),
  notify: z.boolean(),
});

/** As typed in the form; everything is checked here. */
export type StaffOrderInput = Omit<z.input<typeof orderSchema>, "shipping" | "billing"> & { shipping: PickAddress; billing: PickAddress | null };
type Basket = z.output<typeof basketSchema>;

async function priceBasket(basket: Basket, destination: { pincode?: string; state?: string } | null): Promise<StaffQuote> {
  const [settings, lines, zones] = await Promise.all([getAllSettings(), loadVariantLines(basket.items.map((i) => ({ variantId: i.variant_id, quantity: i.quantity }))), loadActiveZones()]);
  if (lines.length < basket.items.length) throw new UserFacingError("One of these products doesn't exist any more. Remove it and try again.");
  return computeStaffQuote({
    lines,
    discount: basket.discount,
    delivery: basket.delivery.kind === "area" ? { kind: "area" } : { kind: "custom", title: basket.delivery.title, paise: basket.delivery.amount },
    zones,
    packagingWeightGrams: settings.shipping.packaging_weight_grams,
    destination,
    codFeePaise: basket.payment === "cod" && basket.cod_fee ? settings.checkout.cod_fee_paise : 0,
    tax: settings.tax,
  });
}

/** What the order in the form costs right now. */
export async function quoteStaffOrderAction(input: z.input<typeof basketSchema> & { pincode: string; state: string }): Promise<ActionResult<StaffQuoteView>> {
  return runAdminAction<StaffQuoteView>("orders.write", async () => {
    const basket = basketSchema.parse(input);
    const state = stateSchema.safeParse(input.state);
    const pincode = /^[1-9]\d{5}$/.test(input.pincode) ? input.pincode : undefined;
    return { ok: true, message: null, data: view(await priceBasket(basket, pincode || state.success ? { pincode, state: state.success ? state.data : undefined } : null)) };
  });
}

export type StaffQuoteView = Pick<StaffQuote, "itemCount" | "subtotalPaise" | "discountPaise" | "shippingPaise" | "shippingTitle" | "codFeePaise" | "taxPaise" | "totalPaise" | "errors" | "notes"> & { taxIncluded: boolean; hasZone: boolean };

const view = (q: StaffQuote): StaffQuoteView => ({
  itemCount: q.itemCount,
  subtotalPaise: q.subtotalPaise,
  discountPaise: q.discountPaise,
  shippingPaise: q.shippingPaise,
  shippingTitle: q.shippingTitle,
  codFeePaise: q.codFeePaise,
  taxPaise: q.taxPaise,
  totalPaise: q.totalPaise,
  errors: q.errors,
  notes: q.notes,
  taxIncluded: q.taxBreakdown.mode === "inclusive",
  hasZone: !!q.zoneId,
});

export type StaffOrderDone = { id: string; number: string; url: string | null; phone: string; name: string; emailed: boolean; totalPaise: number };

/** Makes an order for a customer: paid already, cash on delivery, or with a link to pay online. */
export async function createStaffOrderAction(input: StaffOrderInput): Promise<ActionResult<StaffOrderDone>> {
  return runAdminAction<StaffOrderDone>("orders.write", async ({ user }) => {
    const order = orderSchema.parse(input);
    if (order.payment === "paid" && order.paid_by.length < 2) throw new z.ZodError([{ code: "custom", path: ["paid_by"], message: "Say how it was paid", input: "" }]);
    const settings = await getAllSettings();
    let method: string = order.payment === "paid" ? "manual" : order.payment;
    if (order.payment === "link") {
      const open = (await availablePaymentMethods(settings)).filter((m) => m !== "cod");
      if (!order.online || !open.includes(order.online)) throw new UserFacingError("Online payment isn't switched on. Pick another way to pay, or connect it under Settings, Payments.");
      method = order.online;
    }
    // Packs held by payments nobody finished go back on the shelf before we check what is left.
    await releaseExpiredReservations(5).catch((e) => logError("staff_order.release", e));
    const quote = await priceBasket(order, { pincode: order.shipping.pincode, state: order.shipping.state });
    if (quote.errors.length) throw new UserFacingError(quote.errors.join(" "));

    const phone = phoneSchema.parse(order.shipping.phone);
    const email = order.email || emailForPhone(phone);
    const db = requireServiceDb();
    const { data: account } = order.email ? await db.from("profiles").select("id").eq("email", order.email).maybeSingle() : { data: null };
    const token = randomToken(32);
    const { data: created, error } = await db.rpc("create_order", {
      p_order: {
        source: "admin",
        created_by: user.id,
        user_id: account?.id ?? "",
        email,
        phone,
        customer_name: order.shipping.full_name,
        shipping_address: { ...order.shipping, country: "India" },
        billing_address: { ...(order.billing ?? order.shipping), country: "India" },
        payment_method: method,
        manual_method: order.paid_by,
        subtotal_paise: quote.subtotalPaise,
        discount_paise: quote.discountPaise,
        shipping_paise: quote.shippingPaise,
        cod_fee_paise: quote.codFeePaise,
        tax_paise: quote.taxPaise,
        prices_include_tax: settings.tax.prices_include_tax,
        tax_breakdown: quote.taxBreakdown,
        total_paise: quote.totalPaise,
        discounts: quote.discountPaise > 0 ? [{ id: "", title: quote.discountTitle ?? "Discount", code: "", type: "fixed", amount_paise: quote.discountPaise }] : [],
        shipping_zone_id: quote.zoneId ?? "",
        shipping_method: quote.shippingTitle ?? "",
        delivery_date: order.delivery_date,
        delivery_slot: order.delivery_slot,
        customer_note: order.customer_note,
        staff_note: order.staff_note,
        tags: order.tags,
        access_token_hash: sha256Hex(token),
        reservation_minutes: order.hold_hours * 60,
        order_prefix: settings.store.order_prefix,
      },
      p_items: quote.lines.map((l) => ({ variant_id: l.variantId, quantity: l.quantity, unit_price_paise: l.unitPricePaise, discount_paise: l.discountPaise })),
    });
    if (error || !created) {
      if (error) logError("staff_order.create", error);
      throw new UserFacingError(describeOrderError(error?.message ?? ""));
    }
    const waiting = created.status === "pending_payment";
    if (!waiting && order.payment === "paid" && order.reference) await db.from("orders").update({ payment_reference: order.reference }).eq("id", created.order_id);
    const url = waiting ? `${await getRequestSiteUrl()}/orders/${encodeURIComponent(created.order_number)}?token=${encodeURIComponent(token)}` : null;
    const emailed = order.notify && !whyNoMail(email);
    if (order.notify && hasEmail(email)) after(() => notifyOrder(created.order_id, waiting ? "payment_link" : created.payment_method === "cod" ? "order_placed" : "payment_confirmed", url ? { url } : undefined));
    revalidateStorefront();
    revalidatePath("/admin/orders");
    await logAdminAction({ action: "order.create", entityType: "order", entityId: created.order_id, summary: `Made order ${created.order_number}` });
    return { ok: true, message: `Order ${created.order_number} created.`, data: { id: created.order_id, number: created.order_number, url, phone, name: order.shipping.full_name, emailed, totalPaise: quote.totalPaise } };
  });
}
