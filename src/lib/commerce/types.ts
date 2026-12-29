import type { Tables } from "@/lib/db/database.types";

export type ShippingZone = Pick<
  Tables<"shipping_zones">,
  | "id"
  | "name"
  | "is_active"
  | "sort_order"
  | "match_type"
  | "states"
  | "pincode_prefixes"
  | "rate_type"
  | "flat_rate_paise"
  | "base_weight_grams"
  | "base_rate_paise"
  | "additional_weight_step_grams"
  | "additional_rate_paise"
  | "free_shipping_threshold_paise"
  | "cod_available"
  | "allow_perishable"
  | "delivery_slots"
  | "delivery_estimate"
>;

export type DiscountType = "percent" | "fixed" | "free_shipping" | "buy_x_get_y";

export type DiscountRow = Pick<
  Tables<"discounts">,
  | "id"
  | "title"
  | "method"
  | "code"
  | "type"
  | "value"
  | "max_discount_paise"
  | "applies_to"
  | "target_ids"
  | "min_subtotal_paise"
  | "min_quantity"
  | "buy_quantity"
  | "get_quantity"
  | "get_percent"
  | "eligibility"
  | "customer_tags"
  | "usage_limit"
  | "per_customer_limit"
  | "starts_at"
  | "ends_at"
  | "is_active"
>;

export type QuoteLine = {
  variantId: string;
  productId: string;
  productSlug: string;
  title: string;
  variantTitle: string;
  sku: string;
  imageUrl: string | null;
  unitPricePaise: number;
  mrpPaise: number;
  quantity: number;
  weightGrams: number;
  gstRate: number | null;
  hsnCode: string | null;
  /** Packs that can be sold right now (Infinity when stock isn't tracked or can be back-ordered). */
  stock: number;
  available: boolean;
  isPerishable: boolean;
  /** The product's category and its parent, for discounts limited to categories. */
  categoryIds: string[];
  collectionIds: string[];
};

/**
 * razorpay / phonepe: payment gateways. upi_manual: paid to the shop's own UPI ID,
 * confirmed by staff. gift_card: fully covered by a gift card. manual: taken by
 * staff outside the website (cash, bank transfer).
 */
export type PaymentMethod = "razorpay" | "phonepe" | "upi_manual" | "cod" | "gift_card" | "manual";

/** What a customer can pick at checkout. */
export const CHECKOUT_METHODS = ["razorpay", "phonepe", "upi_manual", "cod"] as const;
export type CheckoutMethod = (typeof CHECKOUT_METHODS)[number];

export type TaxBreakdown = {
  configured: boolean;
  mode: "inclusive" | "exclusive";
  intra_state: boolean;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  rates: { rate: number; taxable_paise: number; tax_paise: number }[];
  note?: string;
};

export type ShippingQuote =
  | { status: "pending_address" }
  | { status: "disabled" }
  | { status: "unserviceable"; reason: string }
  | {
      status: "ok";
      zoneId: string;
      zoneName: string;
      paise: number;
      isFree: boolean;
      deliveryEstimate: string | null;
      codAvailable: boolean;
      slotsOffered: boolean;
      freeShippingThresholdPaise: number | null;
    };

export type AppliedDiscount = { id: string; title: string; code: string | null; type: DiscountType; amountPaise: number };

export type GiftCardUse = { id: string; last4: string; balancePaise: number; usedPaise: number };

export type Quote = {
  lines: (QuoteLine & { lineTotalPaise: number; discountPaise: number })[];
  itemCount: number;
  weightGrams: number;
  subtotalPaise: number;
  mrpTotalPaise: number;
  discountPaise: number;
  discounts: AppliedDiscount[];
  /** Why the typed code can't be used (null = fine or no code). */
  codeError: string | null;
  freeShipping: boolean;
  shipping: ShippingQuote;
  shippingPaise: number;
  codAvailable: boolean;
  codFeePaise: number;
  taxPaise: number;
  taxBreakdown: TaxBreakdown;
  totalPaise: number;
  giftCard: GiftCardUse | null;
  /** What is left to pay with the chosen payment method. */
  duePaise: number;
  /** Problems that block checkout (shown to the customer). */
  errors: string[];
  canCheckout: boolean;
};
