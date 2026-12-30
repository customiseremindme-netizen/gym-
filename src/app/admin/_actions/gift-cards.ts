"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import { logAdminAction } from "@/lib/audit";
import { newGiftCardCode } from "@/lib/commerce/gift-cards";
import { todayIst } from "@/lib/db/rpc/helpers";
import { formatINR } from "@/lib/money";
import { sendGiftCard } from "@/lib/notifications/gift-cards";
import { whyNoMail } from "@/lib/notifications/reach";
import { cardAmount, cardDetails, type GiftCardDraft } from "@/lib/products/gift-card";

const PATH = "/admin/products/gift-cards";
const changed = () => revalidatePath(PATH, "layout");

/** Makes a card. Its code is only ever in this answer and in the email: the shop stores no more than a fingerprint of it. */
export async function createGiftCardAction(draft: GiftCardDraft): Promise<ActionResult<{ id: string; code: string; paise: number; mailed: boolean }>> {
  return runAdminAction("giftcards.write", async ({ db }) => {
    const { amount, ...v } = z.object({ amount: cardAmount }).extend(cardDetails(todayIst()).shape).parse(draft);
    const { code, hash, last4 } = newGiftCardCode();
    const { data: id } = check(await db.rpc("issue_gift_card", { p_card: { code_hash: hash, last4, initial_paise: amount, ...v } }), "Could not make the gift card.");
    await logAdminAction({ action: "giftcard.create", entityType: "gift_card", entityId: String(id), summary: `Made a gift card of ${formatINR(amount)} ending in ${last4}${v.recipient_name || v.recipient_email ? ` for ${v.recipient_name ?? v.recipient_email}` : ""}` });
    let mailed = false;
    let message = "Gift card made.";
    if (draft.send && v.recipient_email) {
      const problem = whyNoMail(v.recipient_email);
      mailed = !problem && (await sendGiftCard({ to: v.recipient_email, name: v.recipient_name, code, amountPaise: amount, expiresOn: v.expires_on, message: v.message })).status === "sent";
      message = mailed ? `Gift card made and emailed to ${v.recipient_email}.` : `Gift card made. ${problem ?? "The email could not be sent."} Please send the code yourself.`;
    }
    changed();
    return { ok: true, message, data: { id: String(id), code, paise: amount, mailed } };
  });
}

export async function saveGiftCardAction(id: string, draft: Omit<GiftCardDraft, "amount" | "send">): Promise<ActionResult> {
  return runAdminAction("giftcards.write", async ({ db }) => {
    // A day that has passed may stay as it is; only a new one must lie in the future.
    const { data: card } = check(await db.from("gift_cards").select("last4, expires_on").eq("id", z.uuid().parse(id)).maybeSingle());
    if (!card) throw new UserFacingError("This gift card no longer exists.");
    const v = cardDetails(card.expires_on && card.expires_on === draft.expires_on ? "0000-00-00" : todayIst()).parse(draft);
    check(await db.from("gift_cards").update(v).eq("id", id));
    await logAdminAction({ action: "giftcard.save", entityType: "gift_card", entityId: id, summary: `Changed the gift card ending in ${card.last4}` });
    changed();
    return { ok: true, message: "Gift card saved." };
  });
}

/** Adds or takes money by hand, never below zero or above what the card started with. */
export async function changeGiftCardAction(id: string, way: "add" | "take", amount: string): Promise<ActionResult> {
  return runAdminAction("giftcards.write", async ({ db }) => {
    const card = z.uuid().parse(id);
    const { amount: paise } = z.object({ amount: cardAmount }).parse({ amount });
    const { data, error } = await db.rpc("adjust_gift_card", { p_card_id: card, p_delta_paise: way === "add" ? paise : -paise });
    if (error?.message.startsWith("BALANCE_RANGE")) {
      throw new z.ZodError([{ code: "custom", path: ["amount"], message: way === "add" ? "A card can't hold more than it started with. Make a new card instead." : "There is less than that on the card", input: amount }]);
    }
    const left = Number(check({ data, error }, "Could not change the gift card.").data);
    await logAdminAction({ action: "giftcard.adjust", entityType: "gift_card", entityId: card, summary: `${way === "add" ? "Added" : "Took"} ${formatINR(paise)} ${way === "add" ? "to" : "from"} a gift card, now ${formatINR(left)}` });
    changed();
    return { ok: true, message: `${formatINR(left)} left on the card now.` };
  });
}

export async function switchGiftCardAction(id: string, on: boolean): Promise<ActionResult> {
  return runAdminAction("giftcards.write", async ({ db }) => {
    const { data } = check(await db.from("gift_cards").update({ status: on ? "active" : "disabled" }).eq("id", z.uuid().parse(id)).select("last4").maybeSingle());
    if (!data) throw new UserFacingError("This gift card no longer exists.");
    await logAdminAction({ action: on ? "giftcard.enable" : "giftcard.disable", entityType: "gift_card", entityId: id, summary: `Switched ${on ? "on" : "off"} the gift card ending in ${data.last4}` });
    changed();
    return { ok: true, message: on ? "The card works again." : "The card no longer works." };
  });
}
