import "server-only";
import { getPublicSettings } from "@/lib/settings";
import { formatINR } from "@/lib/money";
import { isKnownPincode, statesForPincode, suggestedStateForPincode } from "@/lib/validation/pincode";
import { loadActiveZones } from "./checkout";
import { quoteShipping } from "./shipping";

export type DeliveryCheck = {
  ok: boolean;
  pincode: string;
  /** The answer in one line. */
  message: string;
  details: string[];
};

/** "2 to 4 working days" → "Arrives in 2 to 4 working days"; "On the day you pick" → "Arrives on the day you pick". */
export function arrives(estimate: string): string {
  return /^\d/.test(estimate) ? `Arrives in ${estimate}` : `Arrives ${estimate.charAt(0).toLowerCase()}${estimate.slice(1)}`;
}

/**
 * Whether the shop delivers to a PIN code, using the same areas and rates as
 * checkout (Settings → Shipping). Checkout always confirms the final charge.
 */
export async function checkDelivery(pincode: string, options: { perishable?: boolean; title?: string; weightGrams?: number } = {}): Promise<DeliveryCheck> {
  const answer = (ok: boolean, message: string, details: string[] = []): DeliveryCheck => ({ ok, pincode, message, details });
  if (!/^[1-9]\d{5}$/.test(pincode)) return answer(false, "Enter a 6-digit PIN code.");
  if (!isKnownPincode(pincode)) return answer(false, "That PIN code doesn't exist. Please check it.");
  const [settings, zones] = await Promise.all([getPublicSettings(), loadActiveZones()]);
  const quoteFor = (state?: string) =>
    quoteShipping({
      zones,
      shippingEnabled: settings.shipping.enabled && zones.length > 0,
      blockedPincodes: settings.shipping.blocked_pincodes,
      destination: { pincode, state },
      weightGrams: (options.weightGrams ?? 500) + settings.shipping.packaging_weight_grams,
      subtotalAfterDiscountPaise: 0,
      freeShipping: false,
      perishableTitles: options.perishable ? [options.title ?? "Fresh produce"] : [],
    });
  // A few PIN ranges are shared by two states: use the state they agree on, or else the main one.
  const key = (q: ReturnType<typeof quoteFor>) => (q.status === "ok" ? `${q.zoneId}` : q.status);
  const options_ = statesForPincode(pincode).map((state) => quoteFor(state));
  const agree = options_.length > 0 && options_.every((q) => key(q) === key(options_[0]!));
  const quote = agree ? options_[0]! : quoteFor(suggestedStateForPincode(pincode) ?? undefined);
  if (quote.status === "disabled") return answer(false, "Online ordering is paused at the moment. Please check back soon.");
  if (quote.status === "unserviceable") return answer(false, options.perishable && /can't travel/.test(quote.reason) ? `This is a fresh item and can't reach ${pincode} in time.` : quote.reason);
  if (quote.status !== "ok") return answer(false, "We'll confirm delivery at checkout.");
  return answer(
    true,
    `We deliver to ${pincode}`,
    [
      quote.deliveryEstimate ? arrives(quote.deliveryEstimate) : null,
      quote.isFree ? "Free delivery" : `Delivery ${formatINR(quote.paise)}${quote.freeShippingThresholdPaise ? `, free from ${formatINR(quote.freeShippingThresholdPaise)}` : ""}`,
      quote.codAvailable && settings.checkout.cod_enabled ? "Cash on delivery available" : null,
    ].filter((d): d is string => !!d),
  );
}
