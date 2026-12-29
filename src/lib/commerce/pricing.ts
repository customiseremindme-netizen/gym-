import { formatINR } from "@/lib/money";
import { chooseDiscounts, type DiscountContext } from "./discounts";
import { quoteShipping } from "./shipping";
import { calculateTax, type TaxSettings } from "./tax";
import type { DiscountRow, PaymentMethod, Quote, QuoteLine, ShippingZone } from "./types";

export type QuoteInput = {
  lines: QuoteLine[];
  discounts: {
    code: DiscountRow | null;
    /** Set when the typed code is unknown or its usage limit is reached (checked in the DB). */
    codeBlockedReason?: string | null;
    automatic: DiscountRow[];
  };
  customer: Omit<DiscountContext, "now">;
  giftCard: { id: string; last4: string; balancePaise: number } | null;
  zones: ShippingZone[];
  checkout: {
    online_payments_enabled: boolean;
    cod_enabled: boolean;
    cod_fee_paise: number;
    cod_max_order_paise: number | null;
    min_order_paise: number;
    max_quantity_per_item: number;
  };
  shipping: { enabled: boolean; blocked_pincodes: string[]; packaging_weight_grams: number };
  tax: TaxSettings;
  destination: { pincode?: string; state?: string } | null;
  paymentMethod: PaymentMethod;
  now: Date;
};

/**
 * Computes the full price breakdown for a basket. This runs ONLY on the
 * server, using prices loaded from the database: totals sent by the browser
 * are never trusted.
 */
export function computeQuote(input: QuoteInput): Quote {
  const errors: string[] = [];

  for (const line of input.lines) {
    if (!line.available) {
      errors.push(`${line.title} is no longer available. Please remove it from your basket.`);
    } else if (line.quantity > line.stock) {
      errors.push(
        line.stock <= 0
          ? `${line.title} is out of stock.`
          : `Only ${line.stock} of ${line.title} left in stock. Please reduce the quantity.`,
      );
    }
    if (line.quantity > input.checkout.max_quantity_per_item) {
      errors.push(`You can buy up to ${input.checkout.max_quantity_per_item} of ${line.title} per order.`);
    }
  }

  const lineTotals = input.lines.map((l) => l.unitPricePaise * l.quantity);
  const subtotalPaise = lineTotals.reduce((a, b) => a + b, 0);
  const mrpTotalPaise = input.lines.reduce((sum, l) => sum + l.mrpPaise * l.quantity, 0);
  const itemCount = input.lines.reduce((sum, l) => sum + l.quantity, 0);
  const weightGrams =
    input.lines.reduce((sum, l) => sum + l.weightGrams * l.quantity, 0) + (input.lines.length > 0 ? input.shipping.packaging_weight_grams : 0);

  const choice = chooseDiscounts(input.lines, { ...input.customer, now: input.now }, input.discounts);
  const discountPaise = choice.amountPaise;
  const lines = input.lines.map((line, i) => ({ ...line, lineTotalPaise: lineTotals[i]!, discountPaise: choice.lineAmounts[i] ?? 0 }));
  const afterDiscount = subtotalPaise - discountPaise;

  if (lines.length > 0 && afterDiscount < input.checkout.min_order_paise) {
    errors.push(`The minimum order value is ${formatINR(input.checkout.min_order_paise)}.`);
  }

  // Delivery
  const shipping = quoteShipping({
    zones: input.zones,
    shippingEnabled: input.shipping.enabled,
    blockedPincodes: input.shipping.blocked_pincodes,
    destination: input.destination,
    weightGrams,
    subtotalAfterDiscountPaise: afterDiscount,
    freeShipping: choice.freeShipping,
    perishableTitles: lines.filter((l) => l.isPerishable).map((l) => l.title),
  });
  const shippingPaise = shipping.status === "ok" ? shipping.paise : 0;
  if (shipping.status === "unserviceable") errors.push(shipping.reason);
  if (shipping.status === "disabled") errors.push("Online ordering is paused at the moment. Please check back soon.");

  // Tax (on goods, after discount)
  const { taxPaise, breakdown } = calculateTax({
    lines: lines.map((l) => ({ lineTotalPaise: l.lineTotalPaise, discountPaise: l.discountPaise, gstRate: l.gstRate })),
    settings: input.tax,
    buyerState: input.destination?.state ?? null,
  });

  const beforeCodFee = afterDiscount + shippingPaise + (breakdown.configured && breakdown.mode === "exclusive" ? taxPaise : 0);

  // A gift card is used first; the chosen payment method covers the rest.
  const coveredByCard = input.giftCard && input.giftCard.balancePaise >= beforeCodFee && beforeCodFee > 0;
  const codAvailable =
    input.checkout.cod_enabled &&
    shipping.status === "ok" &&
    shipping.codAvailable &&
    (input.checkout.cod_max_order_paise === null || beforeCodFee <= input.checkout.cod_max_order_paise);
  let codFeePaise = 0;
  if (!coveredByCard) {
    if (input.paymentMethod === "cod") {
      if (!codAvailable && shipping.status !== "pending_address") errors.push("Cash on delivery is not available for this order.");
      else if (codAvailable) codFeePaise = input.checkout.cod_fee_paise;
    } else if (input.paymentMethod === "razorpay" && !input.checkout.online_payments_enabled) {
      errors.push("Online payment is not available right now.");
    }
  }

  const totalPaise = beforeCodFee + codFeePaise;
  const usedPaise = input.giftCard ? Math.min(input.giftCard.balancePaise, totalPaise) : 0;

  if (lines.length === 0) errors.push("Your basket is empty.");

  return {
    lines,
    itemCount,
    weightGrams,
    subtotalPaise,
    mrpTotalPaise,
    discountPaise,
    discounts: choice.applied,
    codeError: choice.codeError,
    freeShipping: choice.freeShipping,
    shipping,
    shippingPaise,
    codAvailable,
    codFeePaise,
    taxPaise,
    taxBreakdown: breakdown,
    totalPaise,
    giftCard: input.giftCard && usedPaise > 0 ? { ...input.giftCard, usedPaise } : null,
    duePaise: totalPaise - usedPaise,
    errors: [...new Set(errors)],
    canCheckout: errors.length === 0 && shipping.status === "ok",
  };
}
