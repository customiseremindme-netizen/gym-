"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cookieIsSecure, createUser, EmailTakenError, findUserByEmail, startSession } from "@/lib/auth/accounts";
import { cleanPhone, consumeSignupProof, findUserByPhone, issueSignupProof, maskPhone, phoneSignInAvailable, sendPhoneCode, setUserPhone, verifyPhoneCode, type PhonePurpose } from "@/lib/auth/phone";
import { getSessionUser } from "@/lib/auth/session";
import { resolveCart } from "@/lib/commerce/cart";
import { logError } from "@/lib/monitoring";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import { randomToken } from "@/lib/security/tokens";
import { emailSchema, isSafeInternalPath, nameSchema } from "@/lib/validation/common";
import type { FormAnswer } from "./engagement";

export type PhoneStep = FormAnswer & { step?: "code" | "details"; masked?: string };

const PROOF_COOKIE = "shop_phone_signup";
const safeNext = (next: string) => (next && isSafeInternalPath(next) ? next : "/account");
const BAD_NUMBER = "Type a 10-digit Indian mobile number.";
const BAD_CODE = "That code didn't work. Use the newest one we sent, or ask for another.";

async function sendCode(phone: string, purpose: PhonePurpose, userId: string | null): Promise<PhoneStep> {
  if (!(await checkRateLimit("phoneCodeIp", await getClientIp())) || !(await checkRateLimit("phoneCodePhone", phone))) {
    return { ok: false, message: "That was a lot of codes. Please wait 15 minutes and try again." };
  }
  const sent = await sendPhoneCode(phone, purpose, userId).catch((error) => {
    logError("auth.phone_code", error);
    return { ok: false, error: undefined };
  });
  return sent.ok ? { ok: true, message: null, step: "code", masked: maskPhone(phone) } : { ok: false, message: sent.error ?? "We couldn't send the code. Please try again." };
}

/** 1. A six-digit code goes to this number on WhatsApp. */
export async function requestPhoneLoginCodeAction(input: string): Promise<PhoneStep> {
  if (!(await phoneSignInAvailable())) return { ok: false, message: "You can't sign in with a mobile number right now. Please use your email." };
  const phone = cleanPhone(input);
  return phone ? sendCode(phone, "login", null) : { ok: false, message: BAD_NUMBER };
}

/** 2. The right code signs in, or asks a new customer for a name and email. */
export async function verifyPhoneLoginCodeAction(input: string, code: string, next: string): Promise<PhoneStep> {
  const phone = cleanPhone(input);
  if (!phone) return { ok: false, message: BAD_NUMBER };
  if (!(await checkRateLimit("phoneCodeVerify", `${await getClientIp()}:${phone}`))) return { ok: false, message: "That was a lot of tries. Wait 15 minutes, then ask for a new code." };
  if (!(await verifyPhoneCode(phone, "login", code))) return { ok: false, message: BAD_CODE };
  const userId = await findUserByPhone(phone);
  if (!userId) {
    (await cookies()).set(PROOF_COOKIE, await issueSignupProof(phone), { httpOnly: true, sameSite: "lax", secure: await cookieIsSecure(), path: "/", maxAge: 15 * 60 });
    return { ok: true, message: null, step: "details", masked: maskPhone(phone) };
  }
  const { needsTwoStep } = await startSession(userId);
  await resolveCart({ create: false, userId }).catch((e) => logError("auth.merge_cart", e));
  redirect(needsTwoStep ? `/login/two-step?next=${encodeURIComponent(safeNext(next))}` : safeNext(next));
}

/** 3. New customers only: with a name and email, the account is made and signed in. */
export async function completePhoneSignupAction(data: FormData): Promise<PhoneStep> {
  const name = nameSchema.safeParse(data.get("full_name"));
  const email = emailSchema.safeParse(data.get("email"));
  if (!name.success || !email.success) {
    return { ok: false, message: null, errors: { ...(name.success ? {} : { full_name: name.error.issues[0]?.message ?? "Type your name" }), ...(email.success ? {} : { email: email.error.issues[0]?.message ?? "Type your email" }) } };
  }
  const taken: PhoneStep = { ok: false, message: null, errors: { email: "This email has an account already. Sign in with it, then add your number under Security." } };
  if (await findUserByEmail(email.data)) return taken;
  const jar = await cookies();
  const phone = await consumeSignupProof(jar.get(PROOF_COOKIE)?.value ?? "");
  if (!phone) return { ok: false, message: "This took too long. Please start again with a new code." };
  let userId: string;
  try {
    // The email isn't proven yet. Its real owner can still claim it later, which takes this number off.
    userId = await createUser({ email: email.data, password: randomToken(32), fullName: name.data, confirmed: false });
  } catch (error) {
    if (error instanceof EmailTakenError) return taken;
    logError("auth.phone_signup", error);
    return { ok: false, message: "We couldn't make your account. Please try again." };
  }
  if (!(await setUserPhone(userId, phone))) return { ok: false, message: "This number belongs to another account." };
  jar.delete(PROOF_COOKIE);
  await startSession(userId);
  await resolveCart({ create: false, userId }).catch((e) => logError("auth.merge_cart", e));
  redirect(safeNext(String(data.get("next") ?? "")));
}

// ------------------------------------------- a number for an existing account
export async function requestLinkPhoneCodeAction(input: string): Promise<PhoneStep> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  if (!(await phoneSignInAvailable())) return { ok: false, message: "Mobile sign-in isn't available right now." };
  const phone = cleanPhone(input);
  if (!phone) return { ok: false, message: BAD_NUMBER };
  const owner = await findUserByPhone(phone);
  if (owner && owner !== user.id) return { ok: false, message: "This number belongs to another account." };
  return sendCode(phone, "link", user.id);
}

export async function confirmLinkPhoneAction(input: string, code: string): Promise<PhoneStep> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  const phone = cleanPhone(input);
  if (!phone) return { ok: false, message: BAD_NUMBER };
  if (!(await checkRateLimit("phoneCodeVerify", `${await getClientIp()}:${phone}`))) return { ok: false, message: "That was a lot of tries. Please wait 15 minutes." };
  if (!(await verifyPhoneCode(phone, "link", code, user.id))) return { ok: false, message: BAD_CODE };
  if (!(await setUserPhone(user.id, phone))) return { ok: false, message: "This number belongs to another account." };
  return { ok: true, message: `You can now sign in with ${maskPhone(phone)}.` };
}

export async function removeLinkedPhoneAction(): Promise<FormAnswer> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  await setUserPhone(user.id, null);
  return { ok: true, message: "Your number can't be used to sign in any more." };
}
