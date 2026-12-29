import "server-only";
import { getServiceDb } from "@/lib/db/client";
import { getReadyPool } from "@/lib/db/install";
import { all, one } from "@/lib/db/rpc/helpers";
import { emailBrand, notice, paragraph, renderEmail, table } from "@/lib/email/templates";
import { sendEmail, type SendResult } from "@/lib/email/send";
import { replyAddress } from "@/lib/email/sender";
import { formatINR } from "@/lib/money";
import { logError } from "@/lib/monitoring";
import { randomToken, sha256Hex } from "@/lib/security/tokens";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

/**
 * The "you left something in your basket" email. It only ever goes to people who
 * ticked the reminder box at checkout, and only once per basket (staff can send
 * it again by hand).
 */
export async function sendCartReminder(cartId: string): Promise<SendResult> {
  const db = getServiceDb();
  if (!db) return { status: "failed", error: "No database" };
  try {
    const pool = await getReadyPool();
    const cart = await one(pool, "SELECT id, email, customer_name FROM carts WHERE id = ? AND status = 'active' AND recovery_consent = 1 AND email IS NOT NULL", [cartId]);
    const items = await all(
      pool,
      `SELECT p.title, v.title AS variant, v.price_paise, ci.quantity FROM cart_items ci JOIN product_variants v ON v.id = ci.variant_id JOIN products p ON p.id = v.product_id
        WHERE ci.cart_id = ? AND p.status = 'published' AND v.is_active = 1 ORDER BY ci.added_at LIMIT 20`,
      [cartId],
    );
    if (!cart || items.length === 0) return { status: "skipped", error: "The basket is empty, or its owner didn't ask for a reminder." };

    const token = randomToken(32);
    const { data: started, error } = await db.rpc("start_cart_recovery", { p_cart_id: cartId, p_token_hash: sha256Hex(token) });
    if (error) throw error;
    if (!started) return { status: "skipped", error: "This basket can't get a reminder." };

    const [settings, site] = await Promise.all([getAllSettings(), getRequestSiteUrl()]);
    const code = settings.abandoned.discount_code;
    const offer = code ? await one(pool, "SELECT code FROM discounts WHERE UPPER(code) = ? AND is_active = 1 AND (ends_at IS NULL OR ends_at > UTC_TIMESTAMP(3))", [code]) : null;
    const mail = renderEmail({
      brand: emailBrand(settings, site),
      heading: "Your basket is still here",
      greeting: cart.customer_name ? `Hi ${cart.customer_name},` : "Hello,",
      blocks: [
        paragraph("You asked us to remind you. This is what you had picked:"),
        table(items.map((i) => ({ label: String(i.title), note: `${i.variant}, ${i.quantity} ${Number(i.quantity) === 1 ? "pack" : "packs"}`, value: formatINR(Number(i.price_paise) * Number(i.quantity)) }))),
        ...(offer ? [notice(`Use the code ${offer.code} at checkout for something off.`)] : []),
      ],
      button: { label: "Finish your order", url: `${site}/cart/recover?token=${encodeURIComponent(token)}` },
      footnote: "You ticked the reminder box at our checkout. This is the only reminder we send for this basket.",
    });
    return await sendEmail({
      to: String(cart.email),
      subject: `Your basket at ${settings.store.name}`,
      ...mail,
      replyTo: replyAddress(settings),
      fromName: settings.notifications.from_name || settings.store.name,
    });
  } catch (error) {
    logError("cart.reminder", error, { cartId });
    return { status: "failed", error: "Something went wrong" };
  }
}

/** Baskets whose reminder is due (Settings → Checkout). Called by the scheduled job. */
export async function sendDueCartReminders(limit = 20): Promise<number> {
  const { abandoned } = await getAllSettings();
  if (!abandoned.enabled) return 0;
  const pool = await getReadyPool();
  const due = await all(
    pool,
    `SELECT c.id FROM carts c
      WHERE c.status = 'active' AND c.stage = 'checkout' AND c.recovery_consent = 1 AND c.email IS NOT NULL AND c.reminded_at IS NULL
        AND c.updated_at < UTC_TIMESTAMP(3) - INTERVAL ? HOUR AND c.updated_at > UTC_TIMESTAMP(3) - INTERVAL 7 DAY
        AND EXISTS (SELECT 1 FROM cart_items ci WHERE ci.cart_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.email = c.email AND o.created_at > c.updated_at)
      ORDER BY c.updated_at LIMIT ?`,
    [abandoned.delay_hours, limit],
  );
  let sent = 0;
  for (const cart of due) if ((await sendCartReminder(String(cart.id))).status === "sent") sent++;
  return sent;
}
