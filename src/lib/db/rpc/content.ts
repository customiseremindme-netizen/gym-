import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { publicPathFor } from "@/lib/admin/content-paths";
import type { Tables } from "../database.types";
import { q } from "../ddl";
import { raise, type DbContext } from "../rest/context";
import { prepareUpdate } from "../rows";
import { TABLES } from "../schema";
import { actorId, all, bool, decode, draftMarkOf, exec, insertRow, objects, one, requirePerm, str, tx } from "./helpers";
import { movedTo } from "./products";

/** Website content: publish / discard drafts of homepage sections and pages. */

const SECTION_COLUMNS = "page, `key`, type, sort_order, is_visible, content";

async function draftMark(conn: PoolConnection, page: string): Promise<string> {
  const rows = await all(conn, "SELECT id FROM cms_sections WHERE page = ? AND state = 'draft' FOR UPDATE", [page]);
  return draftMarkOf(rows.map((r) => String(r.id)));
}

/** Refuses to go on when somebody else changed the draft since `base` was read. */
async function sameDraft(conn: PoolConnection, page: string, base: string | null) {
  if (base && base !== (await draftMark(conn, page))) raise("DRAFT_CHANGED");
}

/** Keeps the whole draft of a page as it is in the editor. Visitors see it after publish_sections. */
export async function save_sections(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "content.write");
  const page = String(args.p_page ?? "");
  const sections = objects(args.p_sections);
  return tx(pool, async (conn) => {
    await sameDraft(conn, page, str(args.p_base));
    await exec(conn, "DELETE FROM cms_sections WHERE page = ? AND state = 'draft'", [page]);
    for (const [i, s] of sections.entries()) {
      await insertRow(conn, "cms_sections", { page, key: str(s.key), type: str(s.type), state: "draft", sort_order: i, is_visible: bool(s.is_visible), content: s.content ?? {}, updated_by: actorId(ctx) });
    }
    return draftMark(conn, page);
  });
}

export async function publish_sections(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "content.write");
  const page = String(args.p_page ?? "");
  await tx(pool, async (conn) => {
    await sameDraft(conn, page, str(args.p_base));
    await exec(conn, "DELETE FROM cms_sections WHERE page = ? AND state = 'published'", [page]);
    await exec(
      conn,
      `INSERT INTO cms_sections (id, ${SECTION_COLUMNS}, state, updated_by, published_at)
       SELECT UUID(), ${SECTION_COLUMNS}, 'published', ?, UTC_TIMESTAMP(3) FROM cms_sections WHERE page = ? AND state = 'draft'`,
      [actorId(ctx), page],
    );
  });
  return null;
}

export async function discard_section_drafts(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "content.write");
  const page = String(args.p_page ?? "");
  await tx(pool, async (conn) => {
    await exec(conn, "DELETE FROM cms_sections WHERE page = ? AND state = 'draft'", [page]);
    await exec(
      conn,
      `INSERT INTO cms_sections (id, ${SECTION_COLUMNS}, state, updated_by)
       SELECT UUID(), ${SECTION_COLUMNS}, 'draft', ? FROM cms_sections WHERE page = ? AND state = 'published'`,
      [actorId(ctx), page],
    );
  });
  return null;
}

const PAGE_FIELDS = ["kind", "slug", "title", "excerpt", "body_md", "cover_image_url", "cover_image_alt", "author_name", "seo_title", "seo_description", "tags", "data", "requires_owner_review", "published_at"] as const;

/** Makes the draft the version visitors see. An address that changed sends them on to the new one. */
async function putLive(conn: PoolConnection, ctx: DbContext, groupId: string) {
  const draft = decode<Tables<"cms_pages">>("cms_pages", await one(conn, "SELECT * FROM cms_pages WHERE group_id = ? AND state = 'draft' FOR UPDATE", [groupId]));
  if (!draft) raise("DRAFT_NOT_FOUND");
  const live = decode<Tables<"cms_pages">>("cms_pages", await one(conn, "SELECT * FROM cms_pages WHERE group_id = ? AND state = 'published' FOR UPDATE", [groupId]));
  const now = new Date().toISOString();
  await exec(conn, "DELETE FROM cms_pages WHERE group_id = ? AND state = 'published'", [groupId]);
  await insertRow(conn, "cms_pages", {
    ...Object.fromEntries(PAGE_FIELDS.map((f) => [f, draft[f]])),
    group_id: draft.group_id,
    state: "published",
    // Without a day of its own a page keeps the day it first came out; a day still to come gives way to today.
    published_at: draft.published_at ?? (live?.published_at && Date.parse(live.published_at) <= Date.now() ? live.published_at : now),
    updated_by: actorId(ctx),
  });
  if (live && live.slug !== draft.slug) await movedTo(conn, publicPathFor(draft.kind, live.slug), publicPathFor(draft.kind, draft.slug));
}

/**
 * Creates or changes a page. `p_show`: "yes" shows this version in the shop, "no" hides the
 * page, "later" keeps this version aside while the shop goes on showing the earlier one.
 */
export async function save_page(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "content.write");
  const given = (args.p_page ?? {}) as Record<string, unknown>;
  const input: Record<string, unknown> = Object.fromEntries(PAGE_FIELDS.filter((f) => given[f] !== undefined).map((f) => [f, given[f]]));
  const show = String(args.p_show ?? "");
  if (!["yes", "no", "later"].includes(show)) raise("INVALID_SHOW");
  return tx(pool, async (conn) => {
    const id = str(args.p_id) ?? null;
    const rows = id ? await all(conn, "SELECT id, kind, state FROM cms_pages WHERE group_id = ? FOR UPDATE", [id]) : [];
    if (id && !rows.length) raise("NOT_FOUND");
    if (rows.length) input.kind = rows[0]!.kind;
    if (await one(conn, "SELECT 1 AS x FROM cms_pages WHERE kind = ? AND slug = ? AND NOT (group_id <=> ?)", [input.kind, input.slug, id])) raise("SLUG_TAKEN");
    const groupId = id ?? randomUUID();
    const draft = rows.find((r) => r.state === "draft");
    if (draft) {
      const row = prepareUpdate("cms_pages", TABLES.cms_pages!, { ...input, updated_by: actorId(ctx) });
      const cols = Object.keys(row);
      await exec(conn, `UPDATE cms_pages SET ${[...cols.map((c) => `${q(c)} = ?`), "updated_at = CURRENT_TIMESTAMP(3)"].join(", ")} WHERE id = ?`, [...cols.map((c) => row[c]), draft.id]);
    } else {
      await insertRow(conn, "cms_pages", { ...input, group_id: groupId, state: "draft", updated_by: actorId(ctx) });
    }
    if (show === "yes") await putLive(conn, ctx, groupId);
    if (show === "no") await exec(conn, "DELETE FROM cms_pages WHERE group_id = ? AND state = 'published'", [groupId]);
    return groupId;
  });
}

export async function publish_cms_page(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "content.write");
  await tx(pool, (conn) => putLive(conn, ctx, String(args.p_group_id ?? "")));
  return null;
}

/** Throws away changes that were kept aside: the draft becomes the version in the shop again. */
export async function discard_cms_page(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "content.write");
  const groupId = String(args.p_group_id ?? "");
  await tx(pool, async (conn) => {
    const live = decode<Tables<"cms_pages">>("cms_pages", await one(conn, "SELECT * FROM cms_pages WHERE group_id = ? AND state = 'published' FOR UPDATE", [groupId]));
    if (!live) raise("NOT_FOUND");
    await exec(conn, "DELETE FROM cms_pages WHERE group_id = ? AND state = 'draft'", [groupId]);
    await insertRow(conn, "cms_pages", { ...Object.fromEntries(PAGE_FIELDS.map((f) => [f, live[f]])), group_id: groupId, state: "draft", updated_by: actorId(ctx) });
  });
  return null;
}

export async function unpublish_cms_page(ctx: DbContext, args: Record<string, unknown>, pool: Pool) {
  requirePerm(ctx, "content.write");
  await exec(pool, "DELETE FROM cms_pages WHERE group_id = ? AND state = 'published'", [String(args.p_group_id ?? "")]);
  return null;
}
