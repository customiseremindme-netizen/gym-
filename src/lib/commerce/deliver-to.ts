import "server-only";
import { cookies } from "next/headers";
import { isKnownPincode, suggestedStateForPincode } from "@/lib/validation/pincode";

/** The PIN code the visitor picked in the header ("Deliver to 600001"). */
export const PIN_COOKIE = "shop_pin";

export type DeliverTo = { pincode: string; state: string | null };

export async function getDeliverTo(): Promise<DeliverTo | null> {
  const pin = (await cookies()).get(PIN_COOKIE)?.value ?? "";
  if (!/^\d{6}$/.test(pin) || !isKnownPincode(pin)) return null;
  return { pincode: pin, state: suggestedStateForPincode(pin) };
}
