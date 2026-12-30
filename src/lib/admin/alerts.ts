import "server-only";
import type { Permission } from "@/lib/auth/permissions";
import { getReadyPool } from "@/lib/db/install";
import { all, one } from "@/lib/db/rpc/helpers";
import { hourlyJob } from "@/lib/jobs";
import { logError } from "@/lib/monitoring";
import { hasEmail } from "@/lib/orders/contact";
import { pluralize } from "@/lib/utils";
import { whenInText } from "./format";

export type AdminAlert = { id: string; text: string; hint: string; href: string; tone: "bad" | "wait" | "plain" };
export type AdminAlerts = { orders: number; items: AdminAlert[] };

/** Orders that still have to be packed or sent. Used for the number beside "Orders". */
export const TO_FULFIL =
  "o.status = 'placed' AND o.archived_at IS NULL AND o.fulfillment_status IN ('unfulfilled', 'processing', 'packed', 'partially_shipped') AND o.payment_status IN ('paid', 'partially_refunded', 'cod_pending', 'cod_collected')";

/** What is waiting for the shop's staff, as far as this person may see it. */
export async function getAdminAlerts(can: ReadonlySet<Permission>): Promise<AdminAlerts> {
  const items: AdminAlert[] = [];
  let orders = 0;
  const add = (id: string, count: number, text: (n: number) => string, hint: string, href: string, tone: AdminAlert["tone"] = "plain") => {
    if (count > 0) items.push({ id, text: text(count), hint, href, tone });
  };
  try {
    const pool = await getReadyPool();
    if (can.has("orders.read")) {
      const row = await one(
        pool,
        `SELECT SUM(${TO_FULFIL}) AS to_fulfil, SUM(o.needs_attention = 1) AS attention,
                SUM(o.status = 'pending_payment' AND o.payment_method = 'upi_manual' AND o.payment_reference IS NOT NULL) AS upi
           FROM orders o WHERE o.status IN ('placed', 'pending_payment') OR o.needs_attention = 1`,
      );
      orders = Number(row?.to_fulfil ?? 0);
      const returns = await one(pool, "SELECT COUNT(*) AS n FROM return_requests WHERE status IN ('requested', 'received')");
      const failed = await one(pool, "SELECT COUNT(*) AS n FROM notification_log WHERE status = 'failed' AND created_at > UTC_TIMESTAMP(3) - INTERVAL 3 DAY");
      add("attention", Number(row?.attention ?? 0), (n) => `${pluralize(n, "order needs", "orders need")} a look`, "Something unusual happened with a payment or refund.", "/admin/orders?view=attention", "bad");
      add("upi", Number(row?.upi ?? 0), (n) => `${pluralize(n, "UPI payment")} to confirm`, "The customer has sent a payment reference.", "/admin/orders?view=unpaid", "wait");
      add("to-fulfil", orders, (n) => `${pluralize(n, "order")} to pack and send`, "Paid, or cash on delivery.", "/admin/orders?view=unfulfilled", "wait");
      add("returns", Number(returns?.n ?? 0), (n) => `${pluralize(n, "return")} to handle`, "Customers are waiting for an answer or a refund.", "/admin/orders/returns", "wait");
      add("emails", Number(failed?.n ?? 0), (n) => `${pluralize(n, "message")} could not be sent`, "Emails or WhatsApp messages from the last 3 days.", "/admin/settings/notifications", "bad");
    }
    if (can.has("customers.read")) {
      const [message, enquiry] = await Promise.all([
        one(pool, "SELECT COUNT(*) AS n FROM contact_messages WHERE status = 'new'"),
        one(pool, "SELECT COUNT(*) AS n FROM b2b_enquiries WHERE status = 'new'"),
      ]);
      add("messages", Number(message?.n ?? 0), (n) => pluralize(n, "new message"), "From the contact page.", "/admin/customers/messages");
      add("wholesale", Number(enquiry?.n ?? 0), (n) => pluralize(n, "new wholesale enquiry", "new wholesale enquiries"), "From the wholesale page.", "/admin/customers/wholesale");
    }
    if (can.has("reviews.moderate")) {
      const row = await one(pool, "SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'");
      add("reviews", Number(row?.n ?? 0), (n) => `${pluralize(n, "review")} to check`, "They show in the shop once you approve them.", "/admin/customers/reviews");
    }
    if (can.has("inventory.read")) {
      const row = await one(
        pool,
        `SELECT SUM(v.stock <= 0) AS gone, SUM(v.stock > 0 AND v.stock <= v.low_stock_threshold) AS low
           FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.is_active = 1 AND v.track_stock = 1 AND p.status = 'published'`,
      );
      add("sold-out", Number(row?.gone ?? 0), (n) => `${pluralize(n, "pack")} sold out`, "Customers can't order these now.", "/admin/products/inventory?view=out", "wait");
      add("low", Number(row?.low ?? 0), (n) => `${pluralize(n, "pack")} running low`, "At or below the number you set.", "/admin/products/inventory?view=low");
    }
    if (can.has("settings.write")) {
      const job = await hourlyJob();
      if (job.last && !job.working) items.push({ id: "job", text: "The hourly job has stopped", hint: `It last ran ${whenInText(job.last)}. Unpaid orders may be holding stock.`, href: "/admin/settings/integrations", tone: "bad" });
    }
  } catch (error) {
    logError("admin.alerts", error);
  }
  return { orders, items };
}

export type SearchHit = { label: string; hint?: string; href: string; image?: string | null; badge?: string };
export type SearchGroup = { label: string; hits: SearchHit[] };

/** Search over orders, products, customers, offers and pages for the box in the top bar. */
export async function searchAdmin(text: string, can: ReadonlySet<Permission>): Promise<SearchGroup[]> {
  const q = text.trim().slice(0, 80);
  if (q.length < 2) return [];
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const digits = q.replace(/\D/g, "");
  const pool = await getReadyPool();
  const groups: SearchGroup[] = [];
  const push = (label: string, hits: SearchHit[]) => {
    if (hits.length) groups.push({ label, hits });
  };
  if (can.has("orders.read")) {
    const rows = await all(
      pool,
      `SELECT id, order_number, customer_name, total_paise, status, placed_at, created_at FROM orders
        WHERE order_number LIKE ? OR customer_name LIKE ? OR email LIKE ? ${digits.length >= 4 ? "OR phone LIKE ?" : ""} ORDER BY created_at DESC LIMIT 6`,
      [like, like, like, ...(digits.length >= 4 ? [`%${digits}%`] : [])],
    );
    push(
      "Orders",
      rows.map((r) => ({ label: String(r.order_number), hint: `${r.customer_name} · ₹${(Number(r.total_paise) / 100).toLocaleString("en-IN")}`, href: `/admin/orders/${r.id}` })),
    );
  }
  if (can.has("products.read")) {
    const rows = await all(
      pool,
      `SELECT p.id, p.title, p.status, (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order LIMIT 1) AS image, c.name AS category
         FROM products p LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.title LIKE ? OR p.vendor LIKE ? OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND (v.sku LIKE ? OR v.barcode = ?))
        ORDER BY (p.title LIKE ?) DESC, p.status = 'published' DESC, p.title LIMIT 6`,
      [like, like, like, q, like.slice(1)],
    );
    push(
      "Products",
      rows.map((r) => ({ label: String(r.title), hint: [r.category, r.status === "published" ? null : r.status === "draft" ? "Draft" : "Archived"].filter(Boolean).join(" · "), href: `/admin/products/${r.id}`, image: r.image ?? null })),
    );
  }
  if (can.has("customers.read")) {
    const rows = await all(
      pool,
      `SELECT email, MAX(name) AS name, MAX(phone) AS phone FROM (
         SELECT LOWER(email) AS email, full_name AS name, phone FROM profiles WHERE email IS NOT NULL AND (email LIKE ? OR full_name LIKE ? OR phone LIKE ?)
         UNION ALL
         SELECT LOWER(email), customer_name, phone FROM orders WHERE email LIKE ? OR customer_name LIKE ? OR phone LIKE ?
       ) x GROUP BY email LIMIT 5`,
      Array(2).fill([like, like, digits.length >= 4 ? `%${digits}%` : like]).flat(),
    );
    push(
      "Customers",
      rows.map((r) => ({ label: String(r.name || r.email), hint: hasEmail(String(r.email)) ? String(r.email) : String(r.phone ?? ""), href: `/admin/customers/${encodeURIComponent(String(r.email))}` })),
    );
  }
  if (can.has("marketing.write")) {
    const rows = await all(pool, "SELECT id, title, code FROM discounts WHERE title LIKE ? OR code LIKE ? ORDER BY created_at DESC LIMIT 4", [like, like]);
    push("Discounts", rows.map((r) => ({ label: String(r.code || r.title), hint: r.code ? String(r.title) : "Automatic", href: `/admin/discounts/${r.id}` })));
  }
  if (can.has("content.write")) {
    const rows = await all(pool, "SELECT group_id, kind, title FROM cms_pages WHERE state = 'draft' AND title LIKE ? ORDER BY updated_at DESC LIMIT 5", [like]);
    const folder: Record<string, string> = { page: "pages", policy: "pages", recipe: "recipes", post: "journal" };
    push(
      "Pages, recipes and articles",
      rows.map((r) => ({ label: String(r.title), hint: r.kind === "post" ? "Journal" : r.kind === "recipe" ? "Recipe" : r.kind === "policy" ? "Policy" : "Page", href: `/admin/content/${folder[String(r.kind)] ?? "pages"}/${r.group_id}` })),
    );
  }
  return groups;
}
