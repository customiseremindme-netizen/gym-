import "server-only";
import { randomUUID } from "node:crypto";
import { getReadyPool } from "@/lib/db/install";
import { exec, one } from "@/lib/db/rpc/helpers";
import { toSqlDateTime } from "@/lib/db/values";
import { logError } from "@/lib/monitoring";
import { randomToken } from "@/lib/security/tokens";
import { getSetting } from "@/lib/settings";

/**
 * The mailing list. Everyone on it said yes, and the words they agreed to are kept
 * with the date. Every way on or off the list goes through here: the sign-up form,
 * the checkout, the customer's account and staff.
 */

/** Puts an address on the list. Someone who is already on it keeps their first date. True when it's new. */
export async function joinNewsletter(email: string, source: string, consentText?: string): Promise<boolean> {
  const pool = await getReadyPool();
  const address = email.trim().toLowerCase();
  const text = (consentText ?? (await getSetting("newsletter")).consent_text).slice(0, 300);
  const now = toSqlDateTime(new Date());
  const back = await exec(pool, "UPDATE subscribers SET status = 'subscribed', consent_text = ?, consent_at = ?, source = ?, unsubscribed_at = NULL WHERE email = ? AND status <> 'subscribed'", [text, now, source, address]);
  const added = back.affectedRows
    ? back
    : await exec(pool, "INSERT IGNORE INTO subscribers (id, email, status, consent_text, consent_at, source, unsubscribe_token) VALUES (?, ?, 'subscribed', ?, ?, ?, ?)", [randomUUID(), address, text, now, source, randomToken(24)]);
  if (added.affectedRows) await exec(pool, "UPDATE profiles SET marketing_consent = 1 WHERE email = ?", [address]);
  return added.affectedRows > 0;
}

/** Takes an address off the list, by the address itself or by the link in an email. False when there is no such entry. */
export async function leaveNewsletter(by: { email: string } | { token: string }): Promise<boolean> {
  const pool = await getReadyPool();
  const row = "email" in by ? await one(pool, "SELECT id, email FROM subscribers WHERE email = ?", [by.email.trim().toLowerCase()]) : await one(pool, "SELECT id, email FROM subscribers WHERE unsubscribe_token = ?", [by.token]);
  if (!row) return false;
  await exec(pool, "UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = ? WHERE id = ? AND status = 'subscribed'", [toSqlDateTime(new Date()), row.id]);
  await exec(pool, "UPDATE profiles SET marketing_consent = 0 WHERE email = ?", [row.email]);
  return true;
}

export async function isOnNewsletter(email: string): Promise<boolean> {
  return !!(await one(await getReadyPool(), "SELECT 1 AS x FROM subscribers WHERE email = ? AND status = 'subscribed'", [email.trim().toLowerCase()]));
}

/** A new customer who ticked the box joins once the address is proven to be theirs. */
export async function joinAfterConfirming(userId: string): Promise<void> {
  try {
    const row = await one(await getReadyPool(), "SELECT email FROM profiles WHERE id = ? AND marketing_consent = 1 AND email IS NOT NULL", [userId]);
    if (row) await joinNewsletter(String(row.email), "account");
  } catch (error) {
    logError("newsletter.account", error);
  }
}
