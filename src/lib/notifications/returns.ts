import "server-only";
import { emailBrand, lines, notice, paragraph, renderEmail, type EmailBlock } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";
import { logError } from "@/lib/monitoring";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

export type ReturnMail = {
  orderNumber: string;
  customerName: string;
  email: string;
  reason: string;
  details?: string | null;
  items: { title: string; quantity: number }[];
  preferred: string;
};

const itemLines = (r: ReturnMail) => r.items.map((i) => `${i.quantity} × ${i.title}`);

/** Tells the customer we have their request, and staff that there is one. Never throws. */
export async function notifyReturnRequested(r: ReturnMail): Promise<void> {
  try {
    const [settings, site] = await Promise.all([getAllSettings(), getRequestSiteUrl()]);
    const brand = emailBrand(settings, site);
    const fromName = settings.notifications.from_name || settings.store.name;
    const wants = r.preferred === "replacement" ? "A replacement" : "A refund";
    const forCustomer = renderEmail({
      brand,
      heading: "We've got your return request",
      greeting: `Hello ${r.customerName},`,
      blocks: [paragraph(`Thank you for telling us about order ${r.orderNumber}. We read every request ourselves and reply by email.`), lines("What you told us about", itemLines(r)), lines("Why", [r.reason]), lines("What you'd like", [wants])],
      footnote: "Please keep the items and the packaging until you hear from us.",
    });
    const forStaff = renderEmail({
      brand,
      heading: `Return request for ${r.orderNumber}`,
      blocks: [lines("Items", itemLines(r)), lines("Why", [r.reason, ...(r.details ? [r.details] : [])]), lines("The customer would like", [wants])],
      button: { label: "Open returns", url: `${site}/admin/orders/returns` },
    });
    const { admin_recipients, notify_admin_returns } = settings.notifications;
    await Promise.allSettled([
      sendEmail({ to: r.email, subject: `Your return request for ${r.orderNumber}`, fromName, ...forCustomer }),
      notify_admin_returns && admin_recipients.length ? sendEmail({ to: admin_recipients, subject: `Return request: ${r.orderNumber}`, replyTo: r.email, fromName, ...forStaff }) : null,
    ]);
  } catch (error) {
    logError("notify.return_requested", error, { order: r.orderNumber });
  }
}

/** Tells the customer what was decided. Never throws. */
export async function notifyReturnDecision(r: ReturnMail & { decision: "approved" | "declined"; reply: string | null }): Promise<void> {
  try {
    const [settings, site] = await Promise.all([getAllSettings(), getRequestSiteUrl()]);
    const approved = r.decision === "approved";
    const blocks: EmailBlock[] = [
      paragraph(approved ? `Your return for order ${r.orderNumber} is approved.` : `We can't accept the return for order ${r.orderNumber}.`),
      ...(r.reply ? [notice(r.reply)] : []),
      lines("Items", itemLines(r)),
    ];
    const mail = renderEmail({
      brand: emailBrand(settings, site),
      heading: approved ? "Your return is approved" : "About your return request",
      greeting: `Hello ${r.customerName},`,
      blocks,
      footnote: "Reply to this email if you have a question.",
    });
    await sendEmail({ to: r.email, subject: approved ? `Return approved: ${r.orderNumber}` : `Your return request for ${r.orderNumber}`, fromName: settings.notifications.from_name || settings.store.name, ...mail });
  } catch (error) {
    logError("notify.return_decision", error, { order: r.orderNumber });
  }
}
