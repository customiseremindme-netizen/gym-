"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import { fieldError } from "@/lib/admin/product-store";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import { readDiscount, type DiscountDraft } from "@/lib/commerce/discount-draft";
import { describeDiscount } from "@/lib/commerce/discounts";
import { getReadyPool } from "@/lib/db/install";
import { all } from "@/lib/db/rpc/helpers";
import { getSetting } from "@/lib/settings";
import { pluralize } from "@/lib/utils";

const PATH = "/admin/discounts";
const idList = z.array(z.uuid()).min(1).max(500);

function changed() {
  revalidateStorefront();
  revalidatePath(PATH, "layout");
}

export async function saveDiscountAction(id: string | null, draft: DiscountDraft): Promise<ActionResult<{ id: string }>> {
  return runAdminAction("marketing.write", async ({ db }) => {
    const row = readDiscount(draft);
    const query = id
      ? db.from("discounts").update(row).eq("id", z.uuid().parse(id)).select("id").maybeSingle()
      : db.from("discounts").insert(row).select("id").single();
    const { data, error } = await query;
    if (error?.code === "23505") throw fieldError("code", "Another discount has this code already");
    check({ error });
    if (!data) throw new UserFacingError("This discount was deleted in the meantime.");
    await logAdminAction({ action: id ? "discount.save" : "discount.create", entityType: "discount", entityId: data.id, summary: `${id ? "Changed" : "Made"} the discount ${row.code ?? row.title}: ${describeDiscount(row)}` });
    changed();
    return { ok: true, message: id ? "Discount saved." : "Discount made.", data: { id: data.id } };
  });
}

export async function switchDiscountsAction(on: boolean, ids: string[]): Promise<ActionResult> {
  return runAdminAction("marketing.write", async ({ db }) => {
    const { data } = check(await db.from("discounts").update({ is_active: on }).in("id", idList.parse(ids)).select("id, code, title, ends_at"));
    const rows = data ?? [];
    if (!rows.length) throw new UserFacingError("These discounts no longer exist.");
    await logAdminAction({ action: on ? "discount.enable" : "discount.disable", entityType: "discount", entityId: rows.length === 1 ? rows[0]!.id : null, summary: `Switched ${on ? "on" : "off"} ${rows.map((r) => r.code ?? r.title).join(", ")}`.slice(0, 300) });
    changed();
    const over = on ? rows.filter((r) => r.ends_at && new Date(r.ends_at) <= new Date()).length : 0;
    if (over) return { ok: true, message: `Switched on, but ${over === 1 ? "one of them has" : `${over} of them have`} ended. Change the end date to use ${over === 1 ? "it" : "them"} again.` };
    const reminder = on ? null : (await getSetting("abandoned")).discount_code;
    const mailed = !!reminder && rows.some((r) => r.code === reminder);
    return { ok: true, message: `${rows.length === 1 ? "Discount" : pluralize(rows.length, "discount")} switched ${on ? "on" : "off"}.${mailed ? ` Your basket reminders no longer mention ${reminder}.` : ""}` };
  });
}

/** Deletes discounts nobody has used. Used ones are only switched off, because orders and reports refer to them. */
export async function deleteDiscountsAction(ids: string[]): Promise<ActionResult> {
  return runAdminAction("marketing.write", async ({ db }) => {
    const wanted = idList.parse(ids);
    const used = new Set((await all(await getReadyPool(), "SELECT DISTINCT discount_id AS id FROM discount_usages WHERE discount_id IN (?)", [wanted])).map((r) => String(r.id)));
    const unused = wanted.filter((id) => !used.has(id));
    const { data: gone } = unused.length ? check(await db.from("discounts").delete().in("id", unused).select("code, title")) : { data: [] };
    const { data: off } = used.size ? check(await db.from("discounts").update({ is_active: false }).in("id", [...used]).select("code, title")) : { data: [] };
    const names = (rows: { code: string | null; title: string }[] | null) => (rows ?? []).map((r) => r.code ?? r.title).join(", ");
    if (gone?.length) await logAdminAction({ action: "discount.delete", entityType: "discount", summary: `Deleted the discount ${names(gone)}`.slice(0, 300) });
    if (off?.length) await logAdminAction({ action: "discount.disable", entityType: "discount", summary: `Switched off ${names(off)}, used in orders`.slice(0, 300) });
    changed();
    const n = gone?.length ?? 0;
    const m = off?.length ?? 0;
    if (!m) return { ok: true, message: `${n === 1 ? "Discount" : pluralize(n, "discount")} deleted.` };
    const kept = `${m === 1 ? "One was" : `${m} were`} used in orders, so ${m === 1 ? "it stays" : "they stay"} in your records and ${m === 1 ? "is" : "are"} switched off.`;
    return { ok: true, message: n ? `${pluralize(n, "discount")} deleted. ${kept}` : kept.replace("One was", "This discount was") };
  });
}
