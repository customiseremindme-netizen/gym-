import type { EmailEnv } from "@/lib/env";
import type { AllSettings } from "@/lib/settings/schema";

type MailSettings = { store: Pick<AllSettings["store"], "email">; notifications: Pick<AllSettings["notifications"], "reply_to" | "admin_recipients"> };

/** Mail services anyone can join: sharing one says nothing about belonging to the shop. */
const PUBLIC_MAIL = /^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|icloud|rediffmail|zohomail|proton|protonmail)\./;

/** "Shop name <a@b.com>" → "a@b.com" */
const bare = (address: string) => (/<([^>]+)>/.exec(address)?.[1] ?? address).trim().toLowerCase();

/** Gmail sends as the account it logs in with, whatever EMAIL_FROM says. */
export const sendsThroughGmail = (env: EmailEnv) => env.provider === "smtp" && /(^|\.)(gmail|googlemail)\.com$/i.test(env.smtp.host);

/** The address customers really see on the site's emails. */
export function visibleSender(env: EmailEnv): string {
  return bare(env.provider === "smtp" && sendsThroughGmail(env) ? env.smtp.user : env.from);
}

/** Where a customer's reply to one of the site's emails goes. */
export const replyAddress = (s: MailSettings) => s.notifications.reply_to || s.store.email || undefined;

/** Whether an address belongs to the shop: one that is named in Settings, or on the shop's own domain. */
export function isShopAddress(address: string, s: MailSettings): boolean {
  const own = [s.store.email, s.notifications.reply_to, ...s.notifications.admin_recipients].filter(Boolean).map(bare);
  const domain = address.split("@")[1] ?? "";
  return own.includes(address) || (!PUBLIC_MAIL.test(domain) && own.some((a) => a.endsWith(`@${domain}`)));
}
