"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { check, runAdminAction, type ActionResult } from "@/lib/admin/action";
import { loadHomepage } from "@/lib/admin/storefront";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import { cleanContent, MAX_SECTIONS, sectionProblems, type SectionDraft } from "@/lib/cms/section-draft";
import { isSectionType, sectionInfo } from "@/lib/cms/sections";
import type { Db } from "@/lib/db/client";
import type { Json } from "@/lib/db/database.types";
import { oldAddress, readRedirectLines, redirectProblem } from "@/lib/redirect-rules";
import { pluralize } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Homepage editor
// ---------------------------------------------------------------------------

const sectionList = z
  .array(
    z.object({
      key: z.string().regex(/^[a-z0-9_-]{1,40}$/),
      type: z.string().refine(isSectionType),
      visible: z.boolean(),
      content: z.record(z.string(), z.unknown()),
    }),
  )
  .max(MAX_SECTIONS)
  .refine((list) => new Set(list.map((s) => s.key)).size === list.length);

const mark = z.string().regex(/^[0-9a-f]{16}$/).nullable();

const CHANGED_ELSEWHERE = { ok: false, message: "Somebody else has changed the homepage in the meantime.", errors: { conflict: "changed" } } as const;

/**
 * Keeps the editor's state as the draft. Runs by itself while somebody is
 * typing, so it says nothing when it works. Without a mark it replaces
 * whatever draft is there.
 */
export async function saveHomeDraftAction(sections: SectionDraft[], base: string | null): Promise<ActionResult<{ mark: string }>> {
  return runAdminAction("content.write", async ({ db }) => {
    const list = sectionList.safeParse(sections);
    if (!list.success) return { ok: false, message: "The homepage could not be saved. Please reload the page." };
    const rows = list.data.map((s) => ({ key: s.key, type: s.type, is_visible: s.visible, content: cleanContent(s.type as SectionDraft["type"], s.content) }));
    const answer = await db.rpc("save_sections", { p_page: "home", p_sections: rows as unknown as Json, p_base: mark.parse(base) ?? undefined });
    if (answer.error?.message.includes("DRAFT_CHANGED")) return CHANGED_ELSEWHERE;
    return { ok: true, message: null, data: { mark: check(answer).data as string } };
  });
}

/** Shows the draft to visitors, once every visible section is finished. */
export async function publishHomeAction(base: string | null): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    const { draft } = await loadHomepage();
    const open = draft.find((s) => Object.keys(sectionProblems(s)).length > 0);
    if (open) return { ok: false, message: `“${sectionInfo(open.type).label}” isn't finished yet.`, errors: { section: open.key } };
    if (!draft.some((s) => s.visible)) return { ok: false, message: "Show at least one section on the homepage." };
    const answer = await db.rpc("publish_sections", { p_page: "home", p_base: mark.parse(base) ?? undefined });
    if (answer.error?.message.includes("DRAFT_CHANGED")) return CHANGED_ELSEWHERE;
    check(answer, "Could not publish the homepage.");
    await logAdminAction({ action: "home.publish", entityType: "homepage", entityId: "home", summary: "Published the homepage" });
    revalidateStorefront();
    revalidatePath("/admin/store", "layout");
    return { ok: true, message: "Published. Visitors see your new homepage now." };
  });
}

/** Goes back to what visitors see now. */
export async function discardHomeDraftAction(): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    check(await db.rpc("discard_section_drafts", { p_page: "home" }));
    await logAdminAction({ action: "home.discard", entityType: "homepage", entityId: "home", summary: "Dropped the unpublished changes to the homepage" });
    revalidatePath("/admin/store", "layout");
    return { ok: true, message: "Your changes are gone. The homepage stays as visitors see it." };
  });
}

// ---------------------------------------------------------------------------
// Redirects
// ---------------------------------------------------------------------------

async function savedRedirects(db: Db) {
  const { data } = check(await db.from("redirects").select("id, from_path, to_path").limit(20_000));
  return data ?? [];
}

const done = (message: string): ActionResult => {
  revalidateStorefront();
  revalidatePath("/admin/store/redirects");
  return { ok: true, message };
};

/** Adds a redirect, or changes the one with this id. */
export async function saveRedirectAction(id: string | null, input: { from: string; to: string }): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    const typed = z.object({ from: z.string().max(1000), to: z.string().trim().max(500) }).parse(input);
    if (!typed.from.trim()) return { ok: false, message: "Please check the highlighted fields.", errors: { from: "Enter the old address, such as /product/red-rice" } };
    const from = oldAddress(typed.from);
    const others = (await savedRedirects(db)).filter((r) => r.id !== id);
    const taken = others.find((r) => r.from_path === from);
    const problem = taken ? { field: "from", message: `There is already a redirect from here, to ${taken.to_path}` } : redirectProblem(from, typed.to, new Map(others.map((r) => [r.from_path, r.to_path])));
    if (problem) return { ok: false, message: "Please check the highlighted fields.", errors: { [problem.field]: problem.message } };
    const row = { from_path: from, to_path: typed.to };
    if (id) check(await db.from("redirects").update(row).eq("id", z.uuid().parse(id)));
    else check(await db.from("redirects").insert(row));
    await logAdminAction({ action: id ? "redirect.save" : "redirect.add", entityType: "redirect", entityId: id ?? from, summary: `${id ? "Changed" : "Added"} the redirect from ${from} to ${typed.to}` });
    return done(id ? "Redirect saved." : "Redirect added.");
  });
}

const MOST_AT_ONCE = 1000;

/** Adds a pasted list of redirects. Old addresses that are there already get the new target. */
export async function addRedirectsAction(text: string): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    const { lines, problems } = readRedirectLines(z.string().max(400_000).parse(text));
    const refuse = (list: string[]): ActionResult => ({ ok: false, message: "Nothing was added yet. Please correct the list.", errors: { list: [...list.slice(0, 6), ...(list.length > 6 ? [`… and ${list.length - 6} more.`] : [])].join("\n") } });
    if (problems.length) return refuse(problems);
    if (!lines.length) return refuse(["Write at least one line, such as /product/red-rice, /products/red-rice"]);
    if (lines.length > MOST_AT_ONCE) return refuse([`Please add at most ${MOST_AT_ONCE} at a time.`]);
    const saved = await savedRedirects(db);
    const known = new Set(saved.map((r) => r.from_path));
    const all = new Map(saved.map((r) => [r.from_path, r.to_path]));
    for (const l of lines) all.set(l.from, l.to);
    const wrong = lines.flatMap((l) => {
      const others = new Map(all);
      others.delete(l.from);
      const p = redirectProblem(l.from, l.to, others);
      return p ? [`${l.from}: ${p.message}.`] : [];
    });
    if (wrong.length) return refuse(wrong);
    check(await db.from("redirects").upsert(lines.map((l) => ({ from_path: l.from, to_path: l.to })), { onConflict: "from_path" }));
    const changed = lines.filter((l) => known.has(l.from)).length;
    const added = lines.length - changed;
    await logAdminAction({ action: "redirect.add", entityType: "redirect", summary: `Added a list of redirects: ${added} new, ${changed} changed` });
    return done([added ? `${pluralize(added, "redirect")} added.` : "", changed ? `${pluralize(changed, "redirect")} changed.` : ""].filter(Boolean).join(" "));
  });
}

export async function deleteRedirectsAction(ids: string[]): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    const list = z.array(z.uuid()).min(1).max(500).parse(ids);
    const { data } = check(await db.from("redirects").delete().in("id", list).select("from_path"));
    const gone = data ?? [];
    if (!gone.length) return { ok: false, message: "These redirects are gone already." };
    await logAdminAction({ action: "redirect.delete", entityType: "redirect", summary: gone.length === 1 ? `Deleted the redirect from ${gone[0]!.from_path}` : `Deleted ${gone.length} redirects` });
    return done(gone.length === 1 ? "Redirect deleted." : `${gone.length} redirects deleted.`);
  });
}
