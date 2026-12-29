import "server-only";
import { randomInt } from "node:crypto";
import { getServiceDb } from "@/lib/db/client";
import { logError } from "@/lib/monitoring";
import { sha256Hex } from "@/lib/security/tokens";

/** No letters or digits that look alike (0/O, 1/I/L). */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** A new card code, e.g. GIFT-7KQ2-M9XD-R4TB. Only its hash is stored. */
export function newGiftCardCode(): { code: string; hash: string; last4: string } {
  const block = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const parts = [block(), block(), block()];
  const code = `GIFT-${parts.join("-")}`;
  return { code, hash: hashGiftCardCode(code), last4: parts[2]! };
}

export function normalizeGiftCardCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashGiftCardCode(code: string): string {
  return sha256Hex(`gift:${normalizeGiftCardCode(code)}`);
}

export type GiftCard = { id: string; last4: string; balancePaise: number; expiresOn: string | null };

/** Finds a usable card by its code, or says why it can't be used. */
export async function findGiftCard(code: string): Promise<{ card: GiftCard } | { error: string }> {
  const db = getServiceDb();
  if (!db) return { error: "Gift cards can't be checked right now." };
  if (normalizeGiftCardCode(code).length < 12) return { error: "Check the gift card number. It looks like GIFT-XXXX-XXXX-XXXX." };
  const { data, error } = await db.rpc("find_gift_card", { p_code_hash: hashGiftCardCode(code) });
  if (error) {
    logError("giftcards.find", error);
    return { error: "Gift cards can't be checked right now. Please try again." };
  }
  if (!data || data.status !== "active") return { error: "We couldn't find a gift card with that number." };
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  if (data.expires_on && data.expires_on < today) return { error: "This gift card has expired." };
  if (data.balance_paise <= 0) return { error: "This gift card has been used up." };
  return { card: { id: data.id, last4: data.last4, balancePaise: data.balance_paise, expiresOn: data.expires_on } };
}
