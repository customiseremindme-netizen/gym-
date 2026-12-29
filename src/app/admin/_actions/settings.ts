"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction, UserFacingError, check, type ActionResult } from "@/lib/admin/action";
import { getLaunchChecklist } from "@/lib/admin/checklist";
import { logAdminAction } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { revalidateStorefront } from "@/lib/cache";
import type { Db } from "@/lib/db/client";
import { getReadyPool } from "@/lib/db/install";
import { exec, one } from "@/lib/db/rpc/helpers";
import { getPhonePeEnv, getRazorpayEnv } from "@/lib/env";
import { getAllSettings, getSetting } from "@/lib/settings";
import { PUBLIC_SETTINGS, settingsSchemas, type AllSettings, type SettingsKey } from "@/lib/settings/schema";

const SETTING_KEYS = Object.keys(settingsSchemas) as [SettingsKey, ...SettingsKey[]];
const TEMPLATE_KEYS = ["order_placed", "payment_confirmed", "order_shipped", "order_delivered", "order_cancelled", "refund_issued"];

/** Settings that belong to people other than the owner and admins. */
const PERMISSION_FOR: Partial<Record<SettingsKey, "shipping.write" | "content.write" | "marketing.write">> = {
  shipping: "shipping.write",
  delivery: "shipping.write",
  navigation: "content.write",
  footer: "content.write",
  announcement: "content.write",
  product_page: "content.write",
  newsletter: "marketing.write",
};

async function store(db: Db, user: SessionUser, key: SettingsKey, value: unknown) {
  const row = { key, value: value as never, is_public: (PUBLIC_SETTINGS as readonly string[]).includes(key), updated_by: user.id, updated_at: new Date().toISOString() };
  check(await db.from("settings").upsert(row), "Could not save the settings.");
}

/** Problems that would leave customers unable to order. */
function assertUsable(key: SettingsKey, value: Record<string, unknown>) {
  if (key !== "checkout") return;
  const c = value as AllSettings["checkout"];
  if (c.upi_enabled && !c.upi_id) throw new z.ZodError([{ code: "custom", path: ["upi_id"], message: "Enter your UPI ID, or switch UPI off", input: "" }]);
  if (!c.online_payments_enabled && !c.phonepe_enabled && !c.upi_enabled && !c.cod_enabled) throw new UserFacingError("Keep at least one way to pay switched on.");
}

/**
 * Saves one or more settings groups at once. Each value is checked against the same
 * rules the website uses to read it.
 */
export async function saveSettingsAction(groups: Partial<Record<SettingsKey, unknown>>, title: string): Promise<ActionResult> {
  const keys = z.array(z.enum(SETTING_KEYS)).min(1).max(8).safeParse(Object.keys(groups ?? {}));
  if (!keys.success) return { ok: false, message: "Nothing to save." };
  const permissions = [...new Set(keys.data.map((k) => PERMISSION_FOR[k] ?? "settings.write"))];
  // Everything in one form needs the same permission; a mix needs the strictest.
  return runAdminAction(permissions.includes("settings.write") ? "settings.write" : permissions[0]!, async ({ db, user }) => {
    if (permissions.length > 1 && !permissions.includes("settings.write")) throw new UserFacingError("Please save these settings separately.");
    const parsed: [SettingsKey, Record<string, unknown>][] = [];
    for (const key of keys.data) {
      const schema = settingsSchemas[key] as unknown as z.ZodType;
      let value = groups[key];
      // The delivery options don't carry the courier list: keep the saved one.
      if (key === "shipping" && value && typeof value === "object" && (value as Record<string, unknown>).couriers === undefined) {
        value = { ...value, couriers: (await getSetting("shipping")).couriers };
      }
      const result = schema.safeParse(value);
      if (!result.success) throw new z.ZodError(result.error.issues.map((i) => ({ ...i, path: keys.data.length > 1 ? [key, ...i.path] : i.path })));
      const clean = result.data as Record<string, unknown>;
      if (key === "notifications") {
        const templates = (clean.templates ?? {}) as Record<string, unknown>;
        for (const t of Object.keys(templates)) if (!TEMPLATE_KEYS.includes(t)) delete templates[t];
      }
      assertUsable(key, clean);
      parsed.push([key, clean]);
    }
    for (const [key, value] of parsed) await store(db, user, key, value);
    await logAdminAction({ action: "settings.save", entityType: "settings", entityId: keys.data.join(","), summary: `Changed settings: ${z.string().max(60).catch("settings").parse(title)}` });
    revalidateStorefront();
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Settings saved." };
  });
}

// ---------------------------------------------------------------------------
// Opening and closing the store
// ---------------------------------------------------------------------------

/** Opens the store to customers and search engines. */
export async function launchStoreAction(): Promise<ActionResult> {
  return runAdminAction("settings.write", async ({ db, user }) => {
    const pool = await getReadyPool();
    const { checkout } = await getAllSettings();
    const missing: string[] = [];
    if (!Number((await one(pool, "SELECT COUNT(*) AS n FROM products WHERE status = 'published'"))?.n)) missing.push("at least one active product");
    if (!Number((await one(pool, "SELECT COUNT(*) AS n FROM shipping_zones WHERE is_active = 1"))?.n)) missing.push("a delivery area");
    const canPay = checkout.cod_enabled || (checkout.upi_enabled && checkout.upi_id) || (checkout.online_payments_enabled && getRazorpayEnv()) || (checkout.phonepe_enabled && getPhonePeEnv());
    if (!canPay) missing.push("a way to pay");
    if (missing.length) throw new UserFacingError(`Customers couldn't order yet. The store still needs ${missing.join(" and ")}.`);
    const open = (await getLaunchChecklist()).filter((i) => i.required && !i.done).map((i) => i.id);
    await store(db, user, "launch", { live: true });
    await logAdminAction({ action: "store.launch", entityType: "settings", entityId: "launch", summary: "Opened the store", diff: open.length ? { unfinished_steps: open } : null });
    revalidateStorefront();
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Your store is open." };
  });
}

/** Back to "in setup": visitors see a note and search engines stay away. Orders still work. */
export async function closeStoreAction(): Promise<ActionResult> {
  return runAdminAction("settings.write", async ({ db, user }) => {
    await store(db, user, "launch", { live: false });
    await logAdminAction({ action: "store.close", entityType: "settings", entityId: "launch", summary: "Put the store back into setup" });
    revalidateStorefront();
    revalidatePath("/admin", "layout");
    return { ok: true, message: "The store is back in setup." };
  });
}

/** Removes every sample product that came with the store. Past orders keep their item names. */
export async function removeDemoProductsAction(): Promise<ActionResult> {
  return runAdminAction("products.write", async () => {
    const pool = await getReadyPool();
    const result = await exec(pool, "DELETE FROM products WHERE is_demo = 1");
    if (!result.affectedRows) return { ok: true, message: "There were no sample products left." };
    await logAdminAction({ action: "product.remove_demo", entityType: "product", summary: `Removed ${result.affectedRows} sample products` });
    revalidateStorefront();
    revalidatePath("/admin", "layout");
    return { ok: true, message: `Removed ${result.affectedRows} sample products.` };
  });
}
