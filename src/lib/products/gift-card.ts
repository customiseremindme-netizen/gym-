import { z } from "zod";
import { rupeesToPaise } from "@/lib/money";

/** Gift cards made by staff: the form and its checks. */

export const GIFT_CARD_AMOUNTS = ["500", "1000", "2000"];
/** The highest amount of one card, in rupees. */
export const GIFT_CARD_MOST = 100_000;

export const GIFT_CARD_LINES: Record<string, string> = {
  issued: "Card made",
  store_credit: "Store credit",
  order: "Spent",
  refund: "Refund",
  order_released: "Given back, the order was not paid",
  order_cancelled: "Given back, the order was cancelled",
  adjusted: "Changed by hand",
};

export type GiftCardDraft = { amount: string; recipient_name: string; recipient_email: string; message: string; note: string; expires_on: string; send: boolean };

export const blankGiftCard = (): GiftCardDraft => ({ amount: "", recipient_name: "", recipient_email: "", message: "", note: "", expires_on: "", send: true });

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((v) => v || null);

export const cardAmount = z
  .string()
  .transform((v) => rupeesToPaise(v))
  .refine((v): v is number => v !== null && v >= 100, "Enter the amount in rupees")
  .refine((v) => v <= GIFT_CARD_MOST * 100, `Use at most ₹${GIFT_CARD_MOST.toLocaleString("en-IN")}`);

export const cardDetails = (today: string) =>
  z.object({
    recipient_name: text(120),
    recipient_email: z
      .string()
      .trim()
      .toLowerCase()
      .refine((v) => v === "" || z.email().safeParse(v).success, "Check this email address")
      .transform((v) => v || null),
    message: text(300),
    note: text(300),
    expires_on: z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= today), "Choose a day in the future")
      .transform((v) => v || null),
  });
