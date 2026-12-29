"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { redirect } from "next/navigation";
import { completeTwoStep, endAllSessions, startSession } from "@/lib/auth/accounts";
import { verifyPassword } from "@/lib/auth/password";
import { getPendingTwoStepUser, getSessionUser, staffNeedsTwoStepSetup } from "@/lib/auth/session";
import { newRecoveryCodes, newTotpSecret, normalizeRecoveryCode, otpauthUri, verifyTotp } from "@/lib/auth/totp";
import { getReadyPool } from "@/lib/db/install";
import { logError } from "@/lib/monitoring";
import { upiQrSvg } from "@/lib/payments/upi";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import { sha256Hex } from "@/lib/security/tokens";
import { getAllSettings } from "@/lib/settings";
import { isSafeInternalPath } from "@/lib/validation/common";
import type { FormAnswer } from "./engagement";

type Row = { totp_secret: string | null; totp_pending_secret: string | null; totp_enabled_at: string | null; totp_last_step: number | null; recovery_codes: unknown; password_hash: string };

const SIGN_IN = "Please sign in again.";
const WAIT = "That was a lot of attempts. Please wait 10 minutes.";

async function load(userId: string): Promise<Row | null> {
  const [rows] = await (await getReadyPool()).query<RowDataPacket[]>("SELECT totp_secret, totp_pending_secret, totp_enabled_at, totp_last_step, recovery_codes, password_hash FROM auth_users WHERE id = ?", [userId]);
  return (rows[0] as Row | undefined) ?? null;
}

const isStaff = async (userId: string) => (await (await getReadyPool()).query<RowDataPacket[]>("SELECT 1 FROM staff_members WHERE user_id = ?", [userId]))[0].length > 0;

function hashes(raw: unknown): string[] {
  const list = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
}
const hashed = (codes: string[]) => JSON.stringify(codes.map((c) => sha256Hex(normalizeRecoveryCode(c))));

/** Checks a code from the app, or a recovery code, and notes it so it can't be used twice. */
async function checkSecondFactor(userId: string, input: string): Promise<"code" | "recovery" | null> {
  const row = await load(userId);
  if (!row?.totp_secret || !row.totp_enabled_at) return null;
  const pool = await getReadyPool();
  const step = verifyTotp(row.totp_secret, input, row.totp_last_step === null ? null : Number(row.totp_last_step));
  if (step !== null) {
    // One sign-in per code, even when two arrive together.
    const [done] = await pool.query<ResultSetHeader>("UPDATE auth_users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)", [step, userId, step]);
    return done.affectedRows === 1 ? "code" : null;
  }
  const code = normalizeRecoveryCode(input);
  const hash = sha256Hex(code);
  const known = hashes(row.recovery_codes);
  if (code.length !== 12 || !known.includes(hash)) return null;
  const [done] = await pool.query<ResultSetHeader>("UPDATE auth_users SET recovery_codes = ? WHERE id = ? AND JSON_CONTAINS(recovery_codes, JSON_QUOTE(?))", [JSON.stringify(known.filter((h) => h !== hash)), userId, hash]);
  return done.affectedRows === 1 ? "recovery" : null;
}

/** The second half of signing in. */
export async function verifyTwoStepAction(data: FormData): Promise<FormAnswer> {
  const user = await getPendingTwoStepUser();
  if (!user) return { ok: false, message: "This took too long. Please sign in again." };
  if (!(await checkRateLimit("twoStep", user.id)) || !(await checkRateLimit("twoStep", `ip:${await getClientIp()}`))) return { ok: false, message: WAIT };
  const matched = await checkSecondFactor(user.id, String(data.get("code") ?? "").slice(0, 40)).catch((error) => {
    logError("auth.two_step", error);
    return null;
  });
  if (!matched) return { ok: false, message: null, errors: { code: "That code didn't work. Wait for the next one and check the clock on your phone." } };
  await completeTwoStep();
  const next = String(data.get("next") ?? "");
  redirect(next && isSafeInternalPath(next) && !next.startsWith("/auth") ? next : "/account");
}

export type TwoStepAnswer = { ok: boolean; message: string | null; secret?: string; qrSvg?: string; recoveryCodes?: string[] };

/** Starts two-step sign-in: a new secret, shown as a QR code for the authenticator app. */
export async function beginTwoStepAction(): Promise<TwoStepAnswer> {
  const user = await getSessionUser();
  if (!user?.email) return { ok: false, message: SIGN_IN };
  if (!(await checkRateLimit("securityChange", user.id))) return { ok: false, message: WAIT };
  // Already on: it can only be replaced after switching it off, which takes the password and a code.
  if ((await load(user.id))?.totp_enabled_at) return { ok: false, message: "Two-step sign-in is already on." };
  const secret = newTotpSecret();
  await (await getReadyPool()).query("UPDATE auth_users SET totp_pending_secret = ? WHERE id = ?", [secret, user.id]);
  const { store } = await getAllSettings();
  return { ok: true, message: null, secret, qrSvg: await upiQrSvg(otpauthUri({ secret, account: user.email, issuer: store.name || "Store" })) };
}

/** Finishes it with the first code, and shows the recovery codes once. */
export async function confirmTwoStepAction(code: string): Promise<TwoStepAnswer> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: SIGN_IN };
  if (!(await checkRateLimit("twoStep", user.id))) return { ok: false, message: WAIT };
  const row = await load(user.id);
  if (row?.totp_enabled_at) return { ok: false, message: "Two-step sign-in is already on." };
  if (!row?.totp_pending_secret) return { ok: false, message: "Please start again." };
  const step = verifyTotp(row.totp_pending_secret, code, null);
  if (step === null) return { ok: false, message: "That code didn't match. Scan the QR code again and type the newest code." };
  const codes = newRecoveryCodes();
  await (await getReadyPool()).query("UPDATE auth_users SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_enabled_at = UTC_TIMESTAMP(3), totp_last_step = ?, recovery_codes = ? WHERE id = ?", [step, hashed(codes), user.id]);
  // This browser has just proved the second step. Every other one signs in again.
  await endAllSessions(user.id);
  await startSession(user.id, { twoStepDone: true });
  return { ok: true, message: "Two-step sign-in is on.", recoveryCodes: codes };
}

/** A fresh set of recovery codes. The old ones stop working. */
export async function newRecoveryCodesAction(code: string): Promise<TwoStepAnswer> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: SIGN_IN };
  if (!(await checkRateLimit("twoStep", user.id))) return { ok: false, message: WAIT };
  if ((await checkSecondFactor(user.id, code)) !== "code") return { ok: false, message: "Type the code your authenticator app shows now." };
  const codes = newRecoveryCodes();
  await (await getReadyPool()).query("UPDATE auth_users SET recovery_codes = ? WHERE id = ?", [hashed(codes), user.id]);
  return { ok: true, message: "Your old recovery codes no longer work.", recoveryCodes: codes };
}

export async function disableTwoStepAction(password: string, code: string): Promise<FormAnswer> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: SIGN_IN };
  if (!(await checkRateLimit("twoStep", user.id))) return { ok: false, message: WAIT };
  if ((await isStaff(user.id)) && (await getAllSettings()).security.require_staff_two_step) return { ok: false, message: "This store asks all staff to use two-step sign-in, so it stays on." };
  const row = await load(user.id);
  if (!row || !(await verifyPassword(password, row.password_hash))) return { ok: false, message: "That password isn't right." };
  if (!(await checkSecondFactor(user.id, code))) return { ok: false, message: "Type the code your authenticator app shows now, or a recovery code." };
  await (await getReadyPool()).query("UPDATE auth_users SET totp_secret = NULL, totp_pending_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL, recovery_codes = NULL WHERE id = ?", [user.id]);
  return { ok: true, message: "Two-step sign-in is off." };
}

export async function signOutEverywhereAction(): Promise<FormAnswer> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: SIGN_IN };
  if (!(await checkRateLimit("securityChange", user.id))) return { ok: false, message: WAIT };
  await endAllSessions(user.id);
  await startSession(user.id, { twoStepDone: true });
  return { ok: true, message: "Every other phone and computer is signed out." };
}

export type TwoStepStatus = { enabled: boolean; recoveryLeft: number; /** Must be switched on before the admin opens. */ needed: boolean; /** Can't be switched off. */ required: boolean; staff: boolean };

export async function twoStepStatus(): Promise<TwoStepStatus> {
  const user = await getSessionUser();
  if (!user) return { enabled: false, recoveryLeft: 0, needed: false, required: false, staff: false };
  const [row, staff, settings, needed] = await Promise.all([load(user.id), isStaff(user.id), getAllSettings(), staffNeedsTwoStepSetup()]);
  return { enabled: !!row?.totp_enabled_at, recoveryLeft: hashes(row?.recovery_codes).length, needed, required: staff && settings.security.require_staff_two_step, staff };
}

/**
 * A customer deletes their own account. Sign-in, details, addresses and saved items go;
 * orders stay for the shop's books, no longer tied to an account.
 */
export async function deleteAccountAction(email: string, code: string): Promise<FormAnswer> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: SIGN_IN };
  if (!(await checkRateLimit("securityChange", user.id))) return { ok: false, message: WAIT };
  if (!user.email || email.trim().toLowerCase() !== user.email.toLowerCase()) return { ok: false, message: "Type your email address exactly as it is shown." };
  if (await isStaff(user.id)) return { ok: false, message: "You work in this store. Ask the owner to remove you from the staff list first." };
  if ((await load(user.id))?.totp_enabled_at && !(await checkSecondFactor(user.id, code))) return { ok: false, message: "Type the code your authenticator app shows now, or a recovery code." };
  try {
    await endAllSessions(user.id);
    await (await getReadyPool()).query("DELETE FROM auth_users WHERE id = ?", [user.id]);
  } catch (error) {
    logError("account.delete", error);
    return { ok: false, message: "We couldn't delete your account. Please try again or contact us." };
  }
  redirect("/?account=deleted");
}
