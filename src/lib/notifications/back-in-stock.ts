import "server-only";
import { getServiceDb } from "@/lib/db/client";
import { getReadyPool } from "@/lib/db/install";
import { all } from "@/lib/db/rpc/helpers";
import { emailBrand, paragraph, renderEmail } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";
import { replyAddress } from "@/lib/email/sender";
import { getEmailEnv } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { logError } from "@/lib/monitoring";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

/**
 * Writes to people who asked "email me when it's back" about packs that can be bought again.
 * Each request is answered once. Called after stock changes in the admin and by the hourly job
 * (for stock that came back from a cancelled order). Never throws.
 */
export async function sendBackInStock(limit = 40): Promise<number> {
  try {
    const db = getServiceDb();
    if (!db || !getEmailEnv()) return 0;
    const pool = await getReadyPool();
    const due = await all(
      pool,
      `SELECT a.id, a.email, v.sku, v.title AS pack, v.price_paise, p.title, p.slug
         FROM stock_alerts a JOIN product_variants v ON v.id = a.variant_id JOIN products p ON p.id = v.product_id
        WHERE a.notified_at IS NULL AND p.status = 'published' AND v.is_active = 1 AND (v.stock > 0 OR v.track_stock = 0 OR v.allow_backorder = 1)
        ORDER BY a.created_at LIMIT ?`,
      [limit],
    );
    if (!due.length) return 0;
    const [settings, site] = await Promise.all([getAllSettings(), getRequestSiteUrl()]);
    let sent = 0;
    for (const a of due) {
      const mail = renderEmail({
        brand: emailBrand(settings, site),
        heading: `${a.title} is back`,
        greeting: "Hello,",
        blocks: [paragraph(`You asked us to tell you when ${a.title} (${a.pack}) can be bought again. It can now, for ${formatINR(Number(a.price_paise))}.`)],
        button: { label: "Go to the product", url: `${site}/products/${a.slug}?pack=${encodeURIComponent(String(a.sku))}` },
        footnote: "This is the only email we send for this request.",
      });
      const result = await sendEmail({
        to: String(a.email),
        subject: `Back in stock: ${a.title}`,
        ...mail,
        replyTo: replyAddress(settings),
        fromName: settings.notifications.from_name || settings.store.name,
      });
      if (result.status !== "sent") continue;
      sent++;
      await db.from("stock_alerts").update({ notified_at: new Date().toISOString() }).eq("id", String(a.id));
    }
    return sent;
  } catch (error) {
    logError("stock_alert.send", error);
    return 0;
  }
}
