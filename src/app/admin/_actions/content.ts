"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import { publicPathFor } from "@/lib/admin/content-paths";
import { logAdminAction } from "@/lib/audit";
import { revalidateStorefront } from "@/lib/cache";
import { areaOf, isFixedPage, KIND_WORDS, PAGE_AREAS, readPage, type PageDraft, type PageKind } from "@/lib/cms/page-draft";
import type { Json } from "@/lib/db/database.types";
import { getReadyPool } from "@/lib/db/install";
import { all } from "@/lib/db/rpc/helpers";
import { pluralize } from "@/lib/utils";
import { slugify } from "@/lib/validation/common";

/** Pages, policies, recipes, journal posts and questions. */

const idList = z.array(z.uuid()).min(1).max(500);
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

const changed = () => {
  revalidateStorefront();
  revalidatePath("/admin/content", "layout");
};

async function freeSlug(kind: PageKind, title: string): Promise<string> {
  const base = (slugify(title) || "page").slice(0, 110);
  const rows = await all(await getReadyPool(), "SELECT slug FROM cms_pages WHERE kind = ? AND (slug = ? OR slug LIKE ?)", [kind, base, `${base}-%`]);
  const taken = new Set(rows.map((r) => String(r.slug)));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

type Known = { kind: PageKind; slug: string; title: string; toRead: boolean; since: string | null };
async function knownPages(ids: string[]): Promise<Map<string, Known>> {
  const rows = await all(
    await getReadyPool(),
    `SELECT d.group_id, d.kind, d.slug, d.title, d.requires_owner_review, COALESCE(d.published_at, p.published_at) AS since FROM cms_pages d LEFT JOIN cms_pages p ON p.group_id = d.group_id AND p.state = 'published' WHERE d.state = 'draft' AND d.group_id IN (${ids.map(() => "?").join(", ")})`,
    ids,
  );
  return new Map(rows.map((r) => [String(r.group_id), { kind: r.kind as PageKind, slug: String(r.slug), title: String(r.title), toRead: !!Number(r.requires_owner_review), since: r.since ? `${String(r.since).replace(" ", "T")}Z` : null }]));
}

export async function savePageAction(id: string | null, draft: PageDraft): Promise<ActionResult<{ id: string; path: string }>> {
  return runAdminAction("content.write", async ({ db, access }) => {
    const wanted = id === null ? null : z.uuid().parse(id);
    const was = wanted ? (await knownPages([wanted])).get(wanted) : undefined;
    if (wanted && !was) throw new UserFacingError("This page was deleted in the meantime.");
    const kind = was?.kind ?? draft.kind;
    const fixed = !!was && isFixedPage(was.kind, was.slug);
    const live = fixed || draft.live;
    const page = readPage({ ...draft, kind, live, slug: fixed ? was.slug : draft.slug.trim() || (await freeSlug(kind, draft.title)) }, { now: new Date(), was: was?.since ?? null });
    if (kind === "policy" && !page.requires_owner_review && was?.toRead && !access.permissions.has("settings.write")) {
      return { ok: false, message: "Only an owner or admin can approve a policy.", errors: { approved: "Ask an owner or admin to read and approve it" } };
    }
    const answer = await db.rpc("save_page", { p_id: wanted, p_page: page as unknown as Json, p_show: !live ? "no" : wanted && draft.later ? "later" : "yes" });
    if (answer.error?.message.includes("SLUG_TAKEN")) throw new z.ZodError([{ code: "custom", path: ["slug"], message: `Another ${KIND_WORDS[kind]} has this web address already`, input: page.slug }]);
    const saved = check(answer).data as string;
    await logAdminAction({ action: wanted ? "page.save" : "page.create", entityType: kind, entityId: saved, summary: `${wanted ? "Changed" : "Added"} the ${KIND_WORDS[kind]} ${page.title}` });
    changed();
    const planned = !!page.published_at && new Date(page.published_at) > new Date();
    const message = !live ? "Saved. It isn't shown in the shop." : wanted && draft.later ? "Saved aside. The shop still shows the earlier version." : planned ? "Saved. The shop shows it from the day you chose." : wanted ? "Saved, and live in the shop." : `${capital(KIND_WORDS[kind])} added, and live in the shop.`;
    return { ok: true, message, data: { id: saved, path: `${PAGE_AREAS[areaOf(kind)].path}/${saved}` } };
  });
}

/** Shows pages in the shop (their latest saved version), or hides them. */
export async function showPagesAction(show: boolean, ids: string[]): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    const known = await knownPages(idList.parse(ids));
    let done = 0;
    let kept = 0;
    for (const [id, page] of known) {
      if (!show && isFixedPage(page.kind, page.slug)) {
        kept++;
        continue;
      }
      check(await db.rpc(show ? "publish_cms_page" : "unpublish_cms_page", { p_group_id: id }));
      done++;
    }
    if (!done) return { ok: false, message: kept ? "The shop links to these pages, so they stay." : "These pages were deleted in the meantime." };
    const titles = [...known.values()].map((p) => p.title);
    await logAdminAction({ action: show ? "page.publish" : "page.hide", entityType: "cms_pages", entityId: known.size === 1 ? [...known.keys()][0] : null, summary: `${show ? "Showed" : "Hid"} ${titles.slice(0, 10).join(", ")}` });
    changed();
    return { ok: true, message: `${done === 1 ? "Now" : `${done} are now`} ${show ? "live in the shop" : "hidden"}.${kept ? ` ${pluralize(kept, "page")} the shop links to stayed.` : ""}` };
  });
}

/** Goes back to the version that is in the shop. */
export async function discardPageAction(id: string): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    check(await db.rpc("discard_cms_page", { p_group_id: z.uuid().parse(id) }), "This page isn't in the shop any more.");
    revalidatePath("/admin/content", "layout");
    return { ok: true, message: "Back to the version in the shop." };
  });
}

export async function deletePagesAction(ids: string[]): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    const known = await knownPages(idList.parse(ids));
    const free = [...known].filter(([, p]) => !isFixedPage(p.kind, p.slug));
    const kept = known.size - free.length;
    if (!free.length) return { ok: false, message: kept ? "The shop links to these pages, so they can't be deleted. You can change their text." : "These pages were deleted already." };
    check(await db.from("cms_pages").delete().in("group_id", free.map(([id]) => id)));
    const titles = free.map(([, p]) => p.title);
    await logAdminAction({ action: "page.delete", entityType: "cms_pages", entityId: free.length === 1 ? free[0]![0] : null, summary: `Deleted ${titles.slice(0, 10).join(", ")}`, diff: { addresses: free.map(([, p]) => publicPathFor(p.kind, p.slug)) } });
    changed();
    return { ok: true, message: `${titles.length === 1 ? titles[0] : `${titles.length} pages`} deleted.${kept ? ` ${pluralize(kept, "page")} the shop links to stayed.` : ""}` };
  });
}

// ---------------------------------------------------------------------------
// Questions and answers
// ---------------------------------------------------------------------------
export type FaqDraft = { question: string; answer: string; topic: string; shown: boolean; home: boolean };

const faqSchema = z.object({
  question: z.string().trim().min(5, "Write the question").max(300, "Use 300 characters or fewer"),
  answer: z.string().trim().min(2, "Write the answer").max(5000, "Use 5000 characters or fewer"),
  topic: z.string().trim().max(60, "Use 60 characters or fewer").transform((v) => v || "General"),
  shown: z.boolean(),
  home: z.boolean(),
});

export async function saveFaqAction(id: string | null, draft: FaqDraft): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    const wanted = id === null ? null : z.uuid().parse(id);
    const d = faqSchema.parse(draft);
    const row = { question: d.question, answer_md: d.answer, category: d.topic, is_published: d.shown, show_on_home: d.home };
    if (wanted) {
      check(await db.from("faqs").update(row).eq("id", wanted));
    } else {
      // To the end of its topic: the list is ordered by topic first.
      const { data } = check(await db.from("faqs").select("sort_order, category").order("sort_order", { ascending: false }));
      const last = data?.find((f) => f.category === d.topic) ?? data?.[0];
      check(await db.from("faqs").insert({ ...row, sort_order: (last?.sort_order ?? 0) + 1 }));
    }
    await logAdminAction({ action: wanted ? "faq.save" : "faq.create", entityType: "faq", entityId: wanted, summary: `${wanted ? "Changed" : "Added"} the question "${d.question}"` });
    changed();
    return { ok: true, message: wanted ? "Question saved." : "Question added." };
  });
}

export async function deleteFaqAction(id: string): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    const wanted = z.uuid().parse(id);
    const { data } = check(await db.from("faqs").select("question").eq("id", wanted).maybeSingle());
    check(await db.from("faqs").delete().eq("id", wanted));
    await logAdminAction({ action: "faq.delete", entityType: "faq", entityId: wanted, summary: `Deleted the question "${data?.question ?? ""}"` });
    changed();
    return { ok: true, message: "Question deleted." };
  });
}

export async function orderFaqsAction(ids: string[]): Promise<ActionResult> {
  return runAdminAction("content.write", async ({ db }) => {
    check(await db.rpc("set_order", { p_table: "faqs", p_ids: idList.parse(ids) }));
    changed();
    return { ok: true, message: null };
  });
}
