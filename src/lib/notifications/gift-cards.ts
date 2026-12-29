import "server-only";
import { codeBox, emailBrand, notice, paragraph, renderEmail } from "@/lib/email/templates";
import { sendEmail, type SendResult } from "@/lib/email/send";
import { replyAddress } from "@/lib/email/sender";
import { formatINR } from "@/lib/money";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { formatDate } from "@/lib/utils";

/** Emails a gift card (or store credit for an order). This is the only time the full code is sent anywhere. */
export async function sendGiftCard(card: { to: string; name?: string | null; code: string; amountPaise: number; expiresOn?: string | null; message?: string | null; forOrder?: string }): Promise<SendResult> {
  const [settings, site] = await Promise.all([getAllSettings(), getRequestSiteUrl()]);
  const amount = formatINR(card.amountPaise);
  const mail = renderEmail({
    brand: emailBrand(settings, site),
    heading: card.forOrder ? `${amount} store credit` : `A ${amount} gift card for you`,
    greeting: card.name ? `Hi ${card.name},` : "Hello,",
    blocks: [
      paragraph(card.forOrder ? `Here is your refund for order ${card.forOrder} as store credit.` : `You can spend this on anything at ${settings.store.name}.`),
      ...(card.message ? [notice(card.message)] : []),
      codeBox(card.code),
      paragraph(`Type this code in the gift card box at checkout. What you don't use stays on it.${card.expiresOn ? ` It is valid until ${formatDate(card.expiresOn)}.` : ""}`),
    ],
    button: { label: "Go to the shop", url: site },
    footnote: "Keep this email safe: anyone with the code can use it.",
  });
  return sendEmail({ to: card.to, subject: card.forOrder ? `Store credit for ${card.forOrder}` : `Your gift card from ${settings.store.name}`, ...mail, replyTo: replyAddress(settings), fromName: settings.notifications.from_name || settings.store.name });
}
