"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import type { Picture } from "@/lib/admin/file-types";
import { processAndStoreImage, storeDocument } from "@/lib/admin/media";
import { getMediaUsage, getUsageFor } from "@/lib/admin/media-usage";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import { getReadyPool } from "@/lib/db/install";
import { exec } from "@/lib/db/rpc/helpers";
import { pluralize } from "@/lib/utils";

/** Saves one uploaded picture. Used by every picture field in the admin. */
export async function uploadPictureAction(form: FormData): Promise<ActionResult<Picture>> {
  return runAdminAction(["media.write", "products.write"], async ({ user }) => {
    const saved = await processAndStoreImage(form.get("file") as File, String(form.get("folder") ?? "uploads"), {
      allowSvg: form.get("svg") === "1",
      alt: String(form.get("alt") ?? ""),
      uploadedBy: user.id,
    });
    await logAdminAction({ action: "media.upload", entityType: "media", entityId: saved.id, summary: `Uploaded the picture ${saved.name}` });
    return {
      ok: true,
      message: null,
      data: {
        id: saved.id,
        url: saved.url,
        name: saved.name,
        alt: String(form.get("alt") ?? "").slice(0, 200),
        width: saved.width,
        height: saved.height,
        bytes: saved.sizeBytes,
        hasAlpha: saved.hasAlpha,
        createdAt: new Date().toISOString(),
        builtIn: false,
      },
    };
  });
}

/** Saves a lab report or certificate (PDF or photo) and gives back its address. */
export async function uploadDocumentAction(form: FormData): Promise<ActionResult<{ url: string; name: string }>> {
  return runAdminAction(["media.write", "products.write", "inventory.write"], async ({ user }) => {
    const saved = await storeDocument(form.get("file") as File, { folder: "reports", uploadedBy: user.id });
    await logAdminAction({ action: "media.upload", entityType: "media", entityId: saved.id, summary: `Uploaded the document ${saved.name}` });
    return { ok: true, message: null, data: { url: saved.url, name: saved.name } };
  });
}

/**
 * Saves the description of a picture. Places that use it and have no description of their
 * own (or still the old one) get it too; descriptions written by hand stay.
 */
export async function describePictureAction(id: string, alt: string): Promise<ActionResult> {
  return runAdminAction("media.write", async ({ db }) => {
    const next = z.string().trim().max(200, "Use 200 characters or fewer").parse(alt);
    const { data } = check(await db.from("media_assets").select("url, alt").eq("id", z.uuid().parse(id)).maybeSingle());
    if (!data) throw new UserFacingError("This picture was deleted in the meantime.");
    check(await db.from("media_assets").update({ alt: next }).eq("id", id));
    let places = 0;
    if (next) {
      const pool = await getReadyPool();
      const was = data.alt;
      const done = await Promise.all([
        exec(pool, "UPDATE product_images i JOIN products p ON p.id = i.product_id SET i.alt = ? WHERE i.url = ? AND (i.alt = '' OR i.alt = ? OR i.alt = p.title)", [next, data.url, was]),
        exec(pool, "UPDATE categories SET image_alt = ? WHERE image_url = ? AND (COALESCE(image_alt, '') = '' OR image_alt = ?)", [next, data.url, was]),
        exec(pool, "UPDATE collections SET image_alt = ? WHERE image_url = ? AND (COALESCE(image_alt, '') = '' OR image_alt = ?)", [next, data.url, was]),
        exec(pool, "UPDATE cms_pages SET cover_image_alt = ? WHERE cover_image_url = ? AND (COALESCE(cover_image_alt, '') = '' OR cover_image_alt = ?)", [next, data.url, was]),
      ]);
      places = done.reduce((n, r) => n + r.affectedRows, 0);
    }
    if (places) revalidateStorefront();
    revalidatePath("/admin/content/files");
    return { ok: true, message: places ? `Saved, also in ${pluralize(places, "place")} that ${places === 1 ? "uses" : "use"} this picture.` : "Saved." };
  });
}

/** Deletes pictures that nothing uses. A picture still in use stays, and we say where. */
export async function deletePicturesAction(ids: string[]): Promise<ActionResult> {
  return runAdminAction("media.write", async ({ db }) => {
    const wanted = z.array(z.uuid()).min(1).max(200).parse(ids);
    const { data } = check(await db.from("media_assets").select("id, url, file_name").in("id", wanted));
    const rows = data ?? [];
    if (rows.length === 1) {
      const used = await getUsageFor(rows[0]!.url);
      if (used.length) return { ok: false, message: `This picture is still used: ${used.slice(0, 3).join("; ")}${used.length > 3 ? " …" : ""}. Replace it there first.` };
    }
    const usage = await getMediaUsage();
    const free = rows.filter((m) => !usage.has(m.url));
    if (free.length) check(await db.from("media_assets").delete().in("id", free.map((m) => m.id)));
    if (free.length) {
      await logAdminAction({
        action: "media.delete",
        entityType: "media",
        entityId: free.length === 1 ? free[0]!.id : null,
        summary: `Deleted ${pluralize(free.length, "picture")}: ${free
          .map((m) => m.file_name ?? m.url)
          .join(", ")
          .slice(0, 800)}`,
      });
    }
    revalidatePath("/admin/content/files");
    const kept = rows.length - free.length;
    if (!free.length) return { ok: false, message: "All of these pictures are still used." };
    return { ok: true, message: `${pluralize(free.length, "picture")} deleted.${kept ? ` ${kept} still in use ${kept === 1 ? "was" : "were"} kept.` : ""}` };
  });
}
