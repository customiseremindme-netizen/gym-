import "server-only";
import { getEmailEnv } from "@/lib/env";
import { hasEmail } from "@/lib/orders/contact";

/** Why an email can't reach this customer, or null when it can. */
export function whyNoMail(email: string | null | undefined): string | null {
  if (!hasEmail(email)) return "This customer has no email address.";
  return getEmailEnv() ? null : "Email isn't connected yet.";
}
