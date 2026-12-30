"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import type { Db } from "@/lib/db/client";
import { getEmailEnv } from "@/lib/env";
import { sendBackInStock } from "@/lib/notifications/back-in-stock";
import { batchSchema, MOVEMENTS, stockChangeSchema, type BatchDraft, type StockWay } from "@/lib/products/stock";
import { pluralize } from "@/lib/utils";

const changed = () => {
  revalidateStorefront();
  revalidatePath("/admin/products", "layout");
};

/** "Ragi Flour, 1 kg" for messages and the activity list. */
async function packName(db: Db, id: string): Promise<string> {
  const { data } = check(await db.from("product_variants").select("title, products(title)").eq("id", id).maybeSingle());
  if (!data) throw new UserFacingError("This pack was deleted in the meantime.");
  return `${(data.products as { title: string } | null)?.title ?? "Product"}, ${data.title}`;
}

/** Adds, takes away or sets the packs that can be sold. */
export async function changeStockAction(id: string, input: { way: StockWay; amount: number | null; reason: string; note: string }): Promise<ActionResult<{ stock: number }>> {
  return runAdminAction("inventory.write", async ({ db }) => {
    const pack = z.uuid().parse(id);
    const v = stockChangeSchema.parse(input);
    const name = await packName(db, pack);
    const { data, error } = await db.rpc("adjust_stock", {
      p_variant_id: pack,
      p_reason: v.reason,
      p_note: v.note || undefined,
      ...(v.way === "set" ? { p_counted: v.amount } : { p_delta: v.way === "add" ? v.amount : -v.amount }),
    });
    if (error?.message.startsWith("NEGATIVE_STOCK")) throw new z.ZodError([{ code: "custom", path: ["amount"], message: "There are fewer than that", input: v.amount }]);
    const stock = Number(check({ data, error }, "Could not change the stock.").data);
    await logAdminAction({ action: "stock.adjust", entityType: "variant", entityId: pack, summary: `Changed the stock of ${name} to ${stock} (${(MOVEMENTS[v.reason] ?? v.reason).toLowerCase()}${v.note ? `: ${v.note}` : ""})` });
    if (stock > 0) after(() => sendBackInStock());
    changed();
    return { ok: true, message: stock < 0 ? `${name}: ${pluralize(-stock, "pack")} missing for the orders you have.` : `${stock} of ${name} can be sold now.`, data: { stock } };
  });
}

/** Notes a delivery (or corrects one). New ones can go into the stock at once. */
export async function saveBatchAction(id: string | null, packId: string, draft: BatchDraft): Promise<ActionResult> {
  return runAdminAction("inventory.write", async ({ db }) => {
    if (!id && !packId) throw new z.ZodError([{ code: "custom", path: ["pack"], message: "Choose the product", input: "" }]);
    const pack = z.uuid().parse(packId);
    const { add_to_stock, quantity, ...batch } = batchSchema.parse(draft);
    const taken = () => new z.ZodError([{ code: "custom", path: ["batch_code"], message: "This pack has a batch with that number already", input: batch.batch_code }]);
    const name = await packName(db, pack);
    if (id) {
      const { error } = await db.from("stock_batches").update(batch).eq("id", z.uuid().parse(id));
      if (error?.code === "23505") throw taken();
      check({ error });
    } else {
      const { error } = await db.rpc("add_stock_batch", { p_variant_id: pack, p_batch: { ...batch, quantity_received: quantity }, p_add_to_stock: add_to_stock });
      if (error?.message.startsWith("BATCH_EXISTS")) throw taken();
      check({ error }, "Could not save the batch.");
      if (add_to_stock) after(() => sendBackInStock());
    }
    await logAdminAction({ action: id ? "batch.save" : "batch.create", entityType: "variant", entityId: pack, summary: `${id ? "Changed" : "Added"} batch ${batch.batch_code} of ${name}${id ? "" : ` (${pluralize(quantity, "pack")})`}` });
    changed();
    return { ok: true, message: id ? "Batch saved." : add_to_stock ? `Batch added, and ${pluralize(quantity, "pack")} went into the stock.` : "Batch added. The stock stays as it was." };
  });
}

export async function deleteBatchAction(id: string): Promise<ActionResult> {
  return runAdminAction("inventory.write", async ({ db }) => {
    const { data } = check(await db.from("stock_batches").delete().eq("id", z.uuid().parse(id)).select("variant_id, batch_code").maybeSingle());
    if (data) await logAdminAction({ action: "batch.delete", entityType: "variant", entityId: data.variant_id, summary: `Deleted batch ${data.batch_code}` });
    changed();
    return { ok: true, message: "Batch deleted. The stock stays as it is." };
  });
}

/** Writes to everybody who waits for something that can be bought again. */
export async function sendWaitingAction(): Promise<ActionResult> {
  return runAdminAction("inventory.write", async () => {
    if (!getEmailEnv()) return { ok: false, message: "Email isn't connected yet. Set it up first, then these emails go out by themselves." };
    const sent = await sendBackInStock();
    revalidatePath("/admin/products/inventory");
    return { ok: true, message: sent ? `${pluralize(sent, "email")} sent.` : "Nobody is waiting for something that is back in stock." };
  });
}
