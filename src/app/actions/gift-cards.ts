"use server";

import { findGiftCard } from "@/lib/commerce/gift-cards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import type { FormAnswer } from "./engagement";

export type GiftCardAnswer = FormAnswer & { card?: { last4: string; balancePaise: number; expiresOn: string | null } };

/** What is left on a gift card. Limited, so numbers can't be guessed. */
export async function checkGiftCardAction(data: FormData): Promise<GiftCardAnswer> {
  if (!(await checkRateLimit("giftCard", await getClientIp()))) return { ok: false, message: "That was a lot of attempts. Please try again in an hour." };
  const found = await findGiftCard(String(data.get("code") ?? "").slice(0, 40));
  if ("error" in found) return { ok: false, message: null, errors: { code: found.error } };
  const { last4, balancePaise, expiresOn } = found.card;
  return { ok: true, message: null, card: { last4, balancePaise, expiresOn } };
}
