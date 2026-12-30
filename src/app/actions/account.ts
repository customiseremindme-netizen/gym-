"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { logError } from "@/lib/monitoring";
import { joinNewsletter, leaveNewsletter } from "@/lib/newsletter";
import { addressFields, checkPincodeState, nameSchema, phoneSchema, toFieldErrors } from "@/lib/validation/common";
import type { FormAnswer } from "./engagement";

const SIGN_IN: FormAnswer = { ok: false, message: "Please sign in again." };

async function session() {
  const [user, db] = await Promise.all([getSessionUser(), getUserDb()]);
  return user && db ? { user, db } : null;
}

const profileSchema = z.object({ full_name: nameSchema, phone: z.union([z.literal("").transform(() => null), phoneSchema]), marketing_consent: z.boolean() });

export async function updateProfileAction(data: FormData): Promise<FormAnswer> {
  const s = await session();
  if (!s) return SIGN_IN;
  const parsed = profileSchema.safeParse({ full_name: data.get("full_name"), phone: String(data.get("phone") ?? "").trim(), marketing_consent: data.get("marketing_consent") === "on" });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  const { error } = await s.db.from("profiles").update(parsed.data).eq("id", s.user.id);
  if (error) {
    logError("account.profile", error);
    return { ok: false, message: "We couldn't save that. Please try again." };
  }
  if (s.user.email) {
    try {
      if (parsed.data.marketing_consent) await joinNewsletter(s.user.email, "account");
      else await leaveNewsletter({ email: s.user.email });
    } catch (e) {
      logError("account.newsletter", e);
      return { ok: false, message: "Your details are saved, but not your choice about news. Please try again." };
    }
  }
  revalidatePath("/account", "layout");
  return { ok: true, message: "Saved." };
}

const addressSchema = addressFields.extend({ label: z.string().trim().max(40), is_default: z.boolean() }).superRefine(checkPincodeState);

/** Adds an address, or changes one (with its id). Access rules keep each customer to their own. */
export async function saveAddressAction(input: Record<string, unknown> & { id?: string }): Promise<FormAnswer> {
  const s = await session();
  if (!s) return SIGN_IN;
  const parsed = addressSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  const { label, is_default, line2, landmark, ...rest } = parsed.data;
  const { count } = await s.db.from("addresses").select("id", { count: "exact", head: true }).eq("user_id", s.user.id);
  if (!input.id && (count ?? 0) >= 20) return { ok: false, message: "You can keep up to 20 addresses. Delete one first." };
  const main = is_default || (count ?? 0) === 0;
  const record = { ...rest, label: label || null, line2: line2 || null, landmark: landmark || null, is_default: main };
  if (main) await s.db.from("addresses").update({ is_default: false }).eq("user_id", s.user.id);
  const { error } = input.id ? await s.db.from("addresses").update(record).eq("id", input.id).eq("user_id", s.user.id) : await s.db.from("addresses").insert({ ...record, user_id: s.user.id });
  if (error) {
    logError("account.address", error);
    return { ok: false, message: "We couldn't save this address. Please try again." };
  }
  revalidatePath("/account/addresses");
  return { ok: true, message: "Address saved." };
}

export async function deleteAddressAction(id: string): Promise<FormAnswer> {
  const s = await session();
  if (!s) return SIGN_IN;
  const { data: gone, error } = await s.db.from("addresses").delete().eq("id", id).eq("user_id", s.user.id).select("is_default").maybeSingle();
  if (error) return { ok: false, message: "We couldn't delete this address. Please try again." };
  if (gone?.is_default) {
    // The newest one left becomes the main address.
    const { data: next } = await s.db.from("addresses").select("id").eq("user_id", s.user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (next) await s.db.from("addresses").update({ is_default: true }).eq("id", next.id).eq("user_id", s.user.id);
  }
  revalidatePath("/account/addresses");
  return { ok: true, message: "Address deleted." };
}

export async function setMainAddressAction(id: string): Promise<FormAnswer> {
  const s = await session();
  if (!s) return SIGN_IN;
  await s.db.from("addresses").update({ is_default: false }).eq("user_id", s.user.id);
  const { error } = await s.db.from("addresses").update({ is_default: true }).eq("id", id).eq("user_id", s.user.id);
  if (error) return { ok: false, message: "We couldn't change that. Please try again." };
  revalidatePath("/account/addresses");
  return { ok: true, message: "This is your main address now." };
}
