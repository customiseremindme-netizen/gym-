import { formatINR } from "@/lib/money";
import { calculateShippingPaise, findShippingZone } from "./shipping";
import { allocateDiscount, calculateTax, type TaxSettings } from "./tax";
import type { QuoteLine, ShippingZone, TaxBreakdown } from "./types";

/** A discount staff give by hand: an amount or a percentage, with a reason the customer sees. */
export type StaffDiscount = { kind: "amount"; value: number; title: string } | { kind: "percent"; value: number; title: string };
/** The area's normal charge, or one staff typed in. */
export type StaffDelivery = { kind: "area" } | { kind: "custom"; title: string; paise: number };

export type StaffQuote = {
  lines: (QuoteLine & { lineTotalPaise: number; discountPaise: number })[];
  itemCount: number;
  subtotalPaise: number;
  discountPaise: number;
  discountTitle: string | null;
  shippingPaise: number;
  shippingTitle: string | null;
  zoneId: string | null;
  codFeePaise: number;
  taxPaise: number;
  taxBreakdown: TaxBreakdown;
  totalPaise: number;
  /** What stops the order from being made. */
  errors: string[];
  /** Worth knowing, but staff may go ahead. */
  notes: string[];
};

/**
 * Prices an order that staff make by hand (a phone order, a sample, a regular customer).
 * Prices and stock come from the database as always, but staff decide about the discount
 * and the delivery charge, and the shop's order limits don't apply to them.
 */
export function computeStaffQuote(input: {
  lines: QuoteLine[];
  discount: StaffDiscount | null;
  delivery: StaffDelivery;
  zones: ShippingZone[];
  packagingWeightGrams: number;
  destination: { pincode?: string; state?: string } | null;
  codFeePaise: number;
  tax: TaxSettings;
}): StaffQuote {
  const errors: string[] = [];
  const notes: string[] = [];
  for (const line of input.lines) {
    if (line.quantity > line.stock) errors.push(line.stock <= 0 ? `${line.title} (${line.variantTitle}) is out of stock.` : `Only ${line.stock} of ${line.title} (${line.variantTitle}) in stock.`);
  }
  const totals = input.lines.map((l) => l.unitPricePaise * l.quantity);
  const subtotal = totals.reduce((a, b) => a + b, 0);
  const wanted = input.discount ? (input.discount.kind === "percent" ? Math.floor((subtotal * Math.min(100, Math.max(0, input.discount.value))) / 100) : input.discount.value) : 0;
  if (input.discount?.kind === "amount" && wanted > subtotal) notes.push(`The discount is limited to the value of the goods, ${formatINR(subtotal)}.`);
  const discount = Math.max(0, Math.min(wanted, subtotal));
  const shares = allocateDiscount(totals, discount);
  const lines = input.lines.map((l, i) => ({ ...l, lineTotalPaise: totals[i]!, discountPaise: shares[i] ?? 0 }));

  const zone = input.destination?.pincode || input.destination?.state ? findShippingZone(input.zones, input.destination) : null;
  let shipping = 0;
  let shippingTitle: string | null = null;
  if (input.delivery.kind === "custom") {
    shipping = input.delivery.paise;
    shippingTitle = input.delivery.title || (shipping === 0 ? "Free delivery" : "Delivery");
  } else if (zone) {
    const weight = input.lines.reduce((sum, l) => sum + l.weightGrams * l.quantity, 0) + input.packagingWeightGrams;
    shipping = calculateShippingPaise(zone, { weightGrams: weight, subtotalAfterDiscountPaise: subtotal - discount, freeShipping: false }).paise;
    shippingTitle = zone.name;
  } else if (input.destination?.pincode) {
    notes.push("This PIN code isn't in any of your delivery areas. Set a delivery charge yourself, or check the address.");
  }
  if (zone && !zone.allow_perishable && lines.some((l) => l.isPerishable)) notes.push(`You normally don't send fresh products to ${zone.name}.`);

  const { taxPaise, breakdown } = calculateTax({
    lines: lines.map((l) => ({ lineTotalPaise: l.lineTotalPaise, discountPaise: l.discountPaise, gstRate: l.gstRate })),
    settings: input.tax,
    buyerState: input.destination?.state ?? null,
  });
  const total = subtotal - discount + shipping + input.codFeePaise + (breakdown.configured && breakdown.mode === "exclusive" ? taxPaise : 0);

  return {
    lines,
    itemCount: input.lines.reduce((sum, l) => sum + l.quantity, 0),
    subtotalPaise: subtotal,
    discountPaise: discount,
    discountTitle: discount > 0 ? input.discount!.title || "Discount" : null,
    shippingPaise: shipping,
    shippingTitle,
    zoneId: input.delivery.kind === "area" ? (zone?.id ?? null) : null,
    codFeePaise: input.codFeePaise,
    taxPaise,
    taxBreakdown: breakdown,
    totalPaise: total,
    errors,
    notes,
  };
}
