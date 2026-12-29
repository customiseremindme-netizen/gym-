"use server";

import { cookies } from "next/headers";
import { PIN_COOKIE } from "@/lib/commerce/deliver-to";
import { checkDelivery, type DeliveryCheck } from "@/lib/commerce/delivery-check";
import { getProductBySlug } from "@/lib/data/catalog";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";

/**
 * "Deliver to 600001": remembers the PIN code and says whether we deliver there.
 * With `product` the answer is about that product (fresh items don't travel far).
 */
export async function setDeliverToAction(formData: FormData): Promise<DeliveryCheck> {
  const pincode = String(formData.get("pincode") ?? "").replace(/\D/g, "").slice(0, 6);
  if (!(await checkRateLimit("deliveryCheck", await getClientIp()))) {
    return { ok: false, pincode, message: "That was a lot of checks. Please try again in a few minutes.", details: [] };
  }
  const slug = String(formData.get("product") ?? "").slice(0, 160);
  const product = slug ? await getProductBySlug(slug) : null;
  const check = await checkDelivery(pincode, product ? { perishable: product.isPerishable, title: product.title, weightGrams: product.variants[0]?.weightGrams } : {});
  // A real PIN code is worth remembering even where we can't deliver one product.
  if (check.ok || (product && (await checkDelivery(pincode)).ok)) {
    (await cookies()).set(PIN_COOKIE, pincode, { sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 180 * 24 * 60 * 60 });
  }
  return check;
}
