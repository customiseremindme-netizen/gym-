"use server";

import type { RowDataPacket } from "mysql2/promise";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  authenticate,
  confirmEmail,
  consumeToken,
  cookieIsSecure,
  createUser,
  EmailTakenError,
  endAllSessions,
  endSession,
  findUserByEmail,
  issueToken,
  replaceUnconfirmedSignup,
  setPassword,
  startSession,
  type TokenPurpose,
} from "@/lib/auth/accounts";
import { verifyPassword } from "@/lib/auth/password";
import { getSessionUser } from "@/lib/auth/session";
import { resolveCart } from "@/lib/commerce/cart";
import { isDatabaseConfigured } from "@/lib/db/client";
import { getReadyPool } from "@/lib/db/install";
import { sendEmail } from "@/lib/email/send";
import { emailBrand, paragraph, renderEmail } from "@/lib/email/templates";
import { getEmailEnv } from "@/lib/env";
import { logError } from "@/lib/monitoring";
import { joinAfterConfirming } from "@/lib/newsletter";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { emailSchema, isSafeInternalPath, nameSchema, passwordSchema, toFieldErrors } from "@/lib/validation/common";
import type { FormAnswer } from "./engagement";

const text = (data: FormData, name: string) => String(data.get(name) ?? "");
const safe = (next: string) => (next && isSafeInternalPath(next) && !next.startsWith("/auth") ? next : "");
const NO_DATABASE = "Accounts aren't available yet. The store is still being set up.";

/** Proof (httpOnly cookie) that this browser just opened a password link. */
const RESET_COOKIE = "shop_reset";

/** Where to go after signing in: what they were doing, else the admin for staff or the account for customers. */
async function landing(userId: string, next: string): Promise<string> {
  if (safe(next)) return next;
  const [staff] = await (await getReadyPool()).query<RowDataPacket[]>("SELECT 1 FROM staff_members WHERE user_id = ?", [userId]);
  return staff.length ? "/admin" : "/account";
}

/** Signs this browser in, moves the guest basket along, and says where to go. */
async function enter(userId: string, next: string): Promise<string> {
  const { needsTwoStep } = await startSession(userId);
  await resolveCart({ create: false, userId }).catch((e) => logError("auth.merge_cart", e));
  const target = await landing(userId, next);
  return needsTwoStep ? `/login/two-step?next=${encodeURIComponent(target)}` : target;
}

/** Emails a link that works once: to confirm the address, or to choose a new password. */
async function sendAccountLink(input: { userId: string; email: string; name?: string | null; purpose: "verify_email" | "reset_password"; next?: string }): Promise<boolean> {
  const verify = input.purpose === "verify_email";
  const token = await issueToken(input.userId, input.purpose, verify ? 24 * 60 : 60);
  const [site, settings] = await Promise.all([getRequestSiteUrl(), getAllSettings()]);
  const { store } = settings;
  const query = new URLSearchParams({ token, type: verify ? "signup" : "recovery", ...(input.next ? { next: input.next } : {}) });
  const mail = renderEmail({
    brand: emailBrand(settings, site),
    heading: verify ? "Confirm your email" : "Choose a new password",
    greeting: input.name ? `Hello ${input.name},` : undefined,
    blocks: [paragraph(verify ? `One tap and your ${store.name} account is ready.` : "Someone asked for a new password for your account. If it was you, press the button.")],
    button: { label: verify ? "Confirm my email" : "Choose a new password", url: `${site}/auth/confirm?${query}` },
    footnote: verify ? "The link works for 24 hours. If you didn't make an account, ignore this email." : "The link works once, for one hour. If it wasn't you, ignore this email and your password stays as it is.",
  });
  const sent = await sendEmail({ to: input.email, subject: verify ? `Confirm your ${store.name} account` : `New password for ${store.name}`, fromName: store.name, ...mail });
  if (sent.status !== "sent") logError("auth.email", new Error(sent.error ?? sent.status));
  return sent.status === "sent";
}

const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, "Type your password").max(200) });

export async function signInAction(data: FormData): Promise<FormAnswer> {
  const parsed = loginSchema.safeParse({ email: text(data, "email"), password: text(data, "password") });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  const { email, password } = parsed.data;
  if (!(await checkRateLimit("login", `${await getClientIp()}:${email}`)) || !(await checkRateLimit("loginAccount", email))) {
    return { ok: false, message: "That was a lot of attempts. Please wait 15 minutes, then try again." };
  }
  if (!isDatabaseConfigured()) return { ok: false, message: NO_DATABASE };
  const next = safe(text(data, "next"));
  let target: string;
  try {
    const result = await authenticate(email, password);
    if (!result.ok) {
      if (result.reason === "invalid") return { ok: false, message: "The email or the password isn't right." };
      if (getEmailEnv()) {
        // The right password proves it's them: send a fresh link.
        if (await checkRateLimit("confirmResend", email)) await sendAccountLink({ userId: result.userId, email, purpose: "verify_email", next }).catch((e) => logError("auth.resend", e));
        return { ok: false, message: "Please confirm your email first. We've just sent you a new link. Look in spam too." };
      }
      await confirmEmail(result.userId); // No email set up yet, so there is nothing to confirm with.
    }
    target = await enter(result.userId, next);
  } catch (error) {
    logError("auth.signin", error);
    return { ok: false, message: "We couldn't sign you in just now. Please try again in a minute." };
  }
  redirect(target);
}

const registerSchema = z.object({ full_name: nameSchema, email: emailSchema, password: passwordSchema, marketing: z.boolean() });
const LINK_SENT = "Look in your inbox: we've sent you a link. Open it and your account is ready.";

/**
 * Makes a customer account. With email set up, the emailed link switches it on;
 * without, it works at once.
 */
export async function registerAction(data: FormData): Promise<FormAnswer> {
  if (text(data, "hp_check")) return { ok: true, message: LINK_SENT };
  const parsed = registerSchema.safeParse({ full_name: text(data, "full_name"), email: text(data, "email"), password: text(data, "password"), marketing: data.get("marketing") === "on" });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  if (!(await checkRateLimit("signup", await getClientIp()))) return { ok: false, message: "That was a lot of new accounts from here. Please try again later." };
  if (!isDatabaseConfigured()) return { ok: false, message: NO_DATABASE };
  const emailOn = !!getEmailEnv();
  const next = safe(text(data, "next"));
  const account = { email: parsed.data.email, password: parsed.data.password, fullName: parsed.data.full_name, marketingConsent: parsed.data.marketing };
  let target: string;
  try {
    let userId: string;
    try {
      userId = await createUser({ ...account, confirmed: !emailOn });
    } catch (error) {
      if (!(error instanceof EmailTakenError)) throw error;
      const existing = await findUserByEmail(account.email);
      // Never confirmed: this sign-up takes the place of the earlier one.
      const replaced = !!existing && !existing.email_confirmed_at && (await replaceUnconfirmedSignup({ userId: existing.id, ...account, confirm: !emailOn }));
      if (!replaced) {
        // The same answer whether or not there is an account, so nobody can find out who shops here.
        if (emailOn) return { ok: true, message: LINK_SENT };
        return { ok: false, message: null, errors: { email: "There is already an account with this email. Sign in instead." } };
      }
      userId = existing.id;
    }
    if (emailOn) {
      const sent = await sendAccountLink({ userId, email: account.email, name: account.fullName, purpose: "verify_email", next });
      return sent ? { ok: true, message: LINK_SENT } : { ok: false, message: "Your account is made, but our email didn't go out. Try to sign in later and we'll send a new link." };
    }
    await joinAfterConfirming(userId);
    target = await enter(userId, next);
  } catch (error) {
    logError("auth.signup", error);
    return { ok: false, message: "We couldn't make your account. Please try again." };
  }
  redirect(target);
}

export async function forgotPasswordAction(data: FormData): Promise<FormAnswer> {
  const email = emailSchema.safeParse(text(data, "email"));
  if (!email.success) return { ok: false, message: null, errors: { email: "Type the email address of your account" } };
  if (!(await checkRateLimit("passwordReset", await getClientIp()))) return { ok: false, message: "That was a lot of requests. Please try again later." };
  if (!isDatabaseConfigured() || !getEmailEnv()) return { ok: false, message: "We can't send emails yet. Please contact us and we'll help you back in." };
  try {
    const user = await findUserByEmail(email.data);
    if (user) await sendAccountLink({ userId: user.id, email: user.email, purpose: "reset_password" });
  } catch (error) {
    logError("auth.reset", error);
  }
  return { ok: true, message: "If there is an account with that email, a link is on its way. It works for one hour." };
}

/** A new password: with the current one, or right after opening an emailed link. */
export async function updatePasswordAction(data: FormData): Promise<FormAnswer> {
  const password = passwordSchema.safeParse(text(data, "password"));
  if (!password.success) return { ok: false, message: null, errors: { password: password.error.issues[0]?.message ?? "Choose another password" } };
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "You're signed out. Please sign in again, or ask for a new link." };
  if (!(await checkRateLimit("securityChange", user.id))) return { ok: false, message: "Please wait a few minutes and try again." };
  const jar = await cookies();
  try {
    const [rows] = await (await getReadyPool()).query<RowDataPacket[]>("SELECT password_hash FROM auth_users WHERE id = ?", [user.id]);
    const hash = rows[0]?.password_hash as string | undefined;
    const proof = jar.get(RESET_COOKIE)?.value;
    const proven = !!proof && (await consumeToken(proof, "reset_session")) === user.id;
    if (!proven) {
      const current = text(data, "current");
      if (!current) return { ok: false, message: null, errors: { current: "Type your current password" } };
      if (!(await verifyPassword(current, hash))) return { ok: false, message: null, errors: { current: "That isn't your current password" } };
    }
    if (await verifyPassword(password.data, hash)) return { ok: false, message: null, errors: { password: "That is your old password. Choose a new one." } };
    await setPassword(user.id, password.data);
    await endAllSessions(user.id); // Everyone else is signed out; this browser stays in.
    await startSession(user.id, { twoStepDone: true });
    jar.delete(RESET_COOKIE);
  } catch (error) {
    logError("auth.update_password", error);
    return { ok: false, message: "We couldn't change your password. Please try again." };
  }
  return { ok: true, message: "Your new password is set. Other phones and computers are signed out." };
}

/** True right after opening a password link: the form then doesn't ask for the old password. */
export async function hasResetProof(): Promise<boolean> {
  return (await cookies()).has(RESET_COOKIE);
}

export async function signOutAction() {
  await endSession();
  redirect("/");
}

/**
 * Finishes an emailed link when the person presses the button on /auth/confirm. It takes a
 * press, because mail scanners open links by themselves and would use them up.
 */
export async function confirmLinkAction(data: FormData): Promise<void> {
  const purpose: TokenPurpose | null = { signup: "verify_email" as const, recovery: "reset_password" as const }[text(data, "type")] ?? null;
  let target = "/login?error=link";
  if (purpose && isDatabaseConfigured()) {
    try {
      const userId = await consumeToken(text(data, "token"), purpose);
      if (userId) {
        await confirmEmail(userId); // A password link proves the address too.
        if (purpose === "reset_password") {
          const proof = await issueToken(userId, "reset_session", 30);
          (await cookies()).set(RESET_COOKIE, proof, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 60, secure: await cookieIsSecure() });
        }
        target = await enter(userId, purpose === "reset_password" ? "/reset-password" : safe(text(data, "next")));
      }
    } catch (error) {
      logError("auth.confirm", error);
    }
  }
  redirect(target);
}
