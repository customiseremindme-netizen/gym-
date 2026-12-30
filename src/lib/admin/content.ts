import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { areaOf, indiaDay, isFixedPage, KIND_WORDS, PAGE_AREAS, pageToDraft, type PageArea, type PageDraft, type PageKind } from "@/lib/cms/page-draft";
import type { Tables } from "@/lib/db/database.types";
import { getReadyPool } from "@/lib/db/install";
import { all, decode, one } from "@/lib/db/rpc/helpers";
import { publicPathFor } from "./content-paths";
import { like, oneOf, pageOf, param, type SearchParams } from "./params";
import type { PickItem } from "./pick-types";
import { pick } from "./pick";

/** Pages, policies, recipes, journal posts and questions, for the admin. */

/**
 * live = as it is in the shop, changed = the shop shows an earlier version,
 * planned = waits for its day, hidden = not in the shop.
 */
export type PageState = "live" | "changed" | "planned" | "hidden";

export type PageListRow = { id: string; kind: PageKind; title: string; path: string; cover: string | null; state: PageState; toRead: boolean; shownSince: string | null; updatedAt: string; tags: string[]; fixed: boolean };

/** What visitors would notice, as one value: tells whether the draft differs from the page in the shop. */
const print = (a: string) =>
  `MD5(CONCAT_WS('\\n', ${a}.slug, ${a}.title, COALESCE(${a}.excerpt, ''), ${a}.body_md, COALESCE(${a}.cover_image_url, ''), COALESCE(${a}.cover_image_alt, ''), COALESCE(${a}.author_name, ''), COALESCE(${a}.seo_title, ''), COALESCE(${a}.seo_description, ''), COALESCE(CAST(${a}.tags AS CHAR), ''), COALESCE(CAST(${a}.data AS CHAR), ''), ${a}.requires_owner_review))`;

const FROM = "FROM cms_pages d LEFT JOIN cms_pages p ON p.group_id = d.group_id AND p.state = 'published' WHERE d.state = 'draft'";
const STATE = `CASE WHEN p.id IS NULL THEN 'hidden' WHEN ${print("d")} <> ${print("p")} THEN 'changed' WHEN p.published_at > UTC_TIMESTAMP(3) THEN 'planned' ELSE 'live' END`;

export const PAGE_SORTS: Record<string, string> = {
  title: "d.title, d.id",
  "title-za": "d.title DESC, d.id",
  newest: "COALESCE(p.published_at, d.published_at, d.created_at) DESC, d.id",
  oldest: "COALESCE(p.published_at, d.published_at, d.created_at), d.id",
  updated: "d.updated_at DESC, d.id",
};

const iso = (value: unknown) => (value ? `${String(value).replace(" ", "T")}Z` : null);

function toRow(r: RowDataPacket): PageListRow {
  return {
    id: String(r.group_id),
    kind: r.kind as PageKind,
    title: String(r.title),
    path: publicPathFor(String(r.kind), String(r.slug)),
    cover: r.cover_image_url ? String(r.cover_image_url) : null,
    state: r.state as PageState,
    toRead: r.kind === "policy" && !!Number(r.requires_owner_review),
    shownSince: iso(r.shown_since),
    updatedAt: iso(r.updated_at)!,
    tags: JSON.parse(String(r.tags || "[]")) as string[],
    fixed: isFixedPage(String(r.kind), String(r.slug)),
  };
}
const COLUMNS = `d.group_id, d.kind, d.slug, d.title, d.cover_image_url, d.requires_owner_review, d.tags, d.updated_at, p.published_at AS shown_since, ${STATE} AS state`;

export async function loadPageList(area: PageArea, params: SearchParams) {
  const pool = await getReadyPool();
  const { kinds } = PAGE_AREAS[area];
  const { page, size, offset } = pageOf(params);
  const view = param(params, "view");
  const q = param(params, "q", 100);
  const where = [`d.kind IN (${kinds.map(() => "?").join(", ")})`];
  const values: unknown[] = [...kinds];
  if (view === "pages" || view === "policies") {
    where.push("d.kind = ?");
    values.push(view === "pages" ? "page" : "policy");
  }
  if (view === "shown") where.push("p.id IS NOT NULL");
  if (view === "hidden") where.push("p.id IS NULL");
  if (q) {
    where.push("(d.title LIKE ? OR d.slug LIKE ? OR d.body_md LIKE ?)");
    values.push(like(q), like(q), like(q));
  }
  const tag = param(params, "tag", 40);
  if (tag) {
    where.push("JSON_CONTAINS(COALESCE(d.tags, '[]'), JSON_QUOTE(?))");
    values.push(tag);
  }
  const sort = PAGE_SORTS[oneOf(params, "sort", Object.keys(PAGE_SORTS), area === "pages" ? "title" : "newest")]!;
  const sql = `${FROM} AND ${where.join(" AND ")}`;
  const [rows, count, any] = await Promise.all([
    all(pool, `SELECT ${COLUMNS} ${sql} ORDER BY ${sort} LIMIT ? OFFSET ?`, [...values, size, offset]),
    one(pool, `SELECT COUNT(*) AS n ${sql}`, values),
    one(pool, `SELECT COUNT(*) AS n FROM cms_pages WHERE state = 'draft' AND kind IN (${kinds.map(() => "?").join(", ")})`, kinds),
  ]);
  return { rows: rows.map(toRow), total: Number(count?.n ?? 0), any: Number(any?.n ?? 0), page, size };
}

export type LoadedPage = {
  id: string;
  draft: PageDraft;
  state: PageState;
  /** Its address in the shop (the earlier one while changes wait). */
  path: string | null;
  shownSince: string | null;
  updatedAt: string;
  updatedBy: string | null;
  fixed: boolean;
};

export async function loadPage(area: PageArea, id: string): Promise<LoadedPage | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const pool = await getReadyPool();
  const { kinds } = PAGE_AREAS[area];
  const [row, live] = await Promise.all([
    one(pool, `SELECT d.*, ${STATE} AS page_state, f.full_name AS changed_by FROM cms_pages d LEFT JOIN cms_pages p ON p.group_id = d.group_id AND p.state = 'published' LEFT JOIN profiles f ON f.id = d.updated_by WHERE d.group_id = ? AND d.state = 'draft' AND d.kind IN (${kinds.map(() => "?").join(", ")})`, [id, ...kinds]),
    one(pool, "SELECT slug, published_at FROM cms_pages WHERE group_id = ? AND state = 'published'", [id]),
  ]);
  if (!row) return null;
  const { page_state, changed_by, ...columns } = row;
  const page = decode<Tables<"cms_pages">>("cms_pages", columns as RowDataPacket)!;
  const state = page_state as PageState;
  const shownSince = iso(live?.published_at);
  return {
    id,
    draft: pageToDraft(page, { live: !!live, later: state === "changed", shownSince }),
    state,
    path: live ? publicPathFor(page.kind, String(live.slug)) : null,
    shownSince,
    updatedAt: page.updated_at,
    updatedBy: changed_by ? String(changed_by) : null,
    fixed: isFixedPage(page.kind, page.slug),
  };
}

/** The products an ingredient list links to, with their names and pictures. */
export async function linkedProducts(draft: PageDraft): Promise<PickItem[]> {
  const ids = [...new Set(draft.ingredients.map((i) => i.product_id).filter(Boolean))];
  return ids.length ? pick("products", { ids }) : [];
}

/** Tags in use, most used first. */
export async function pageTags(area: PageArea): Promise<string[]> {
  const { kinds } = PAGE_AREAS[area];
  const rows = await all(
    await getReadyPool(),
    `SELECT t.tag, COUNT(*) AS n FROM cms_pages d, JSON_TABLE(d.tags, '$[*]' COLUMNS (tag VARCHAR(40) PATH '$')) t WHERE d.state = 'draft' AND d.kind IN (${kinds.map(() => "?").join(", ")}) AND t.tag IS NOT NULL GROUP BY t.tag ORDER BY n DESC, t.tag LIMIT 100`,
    kinds,
  );
  return rows.map((r) => String(r.tag));
}

export type FaqRow = Pick<Tables<"faqs">, "id" | "question" | "answer_md" | "category" | "is_published" | "show_on_home">;

export async function loadFaqs(): Promise<FaqRow[]> {
  const rows = await all(await getReadyPool(), "SELECT id, question, answer_md, category, is_published, show_on_home FROM faqs ORDER BY sort_order, created_at");
  return rows.map((r) => decode<FaqRow>("faqs", r)!);
}

/** Numbers and the latest changes for the start page of "Content". */
export async function contentOverview() {
  const pool = await getReadyPool();
  const [kinds, faqs, files, recent, toRead] = await Promise.all([
    all(pool, "SELECT d.kind, COUNT(*) AS n, SUM(p.id IS NULL) AS hidden FROM cms_pages d LEFT JOIN cms_pages p ON p.group_id = d.group_id AND p.state = 'published' WHERE d.state = 'draft' GROUP BY d.kind"),
    one(pool, "SELECT COUNT(*) AS n, SUM(is_published = 0) AS hidden FROM faqs"),
    one(pool, "SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes), 0) AS bytes FROM media_assets"),
    all(pool, `SELECT ${COLUMNS}, f.full_name AS changed_by ${FROM.replace(" WHERE", " LEFT JOIN profiles f ON f.id = d.updated_by WHERE")} AND d.updated_by IS NOT NULL ORDER BY d.updated_at DESC LIMIT 6`),
    all(pool, `SELECT ${COLUMNS} ${FROM} AND d.kind = 'policy' AND d.requires_owner_review = 1 ORDER BY d.title`),
  ]);
  const count = (area: PageArea) => {
    const own = kinds.filter((k) => PAGE_AREAS[area].kinds.includes(k.kind as PageKind));
    return { total: own.reduce((n, k) => n + Number(k.n), 0), hidden: own.reduce((n, k) => n + Number(k.hidden ?? 0), 0) };
  };
  return {
    pages: count("pages"),
    recipes: count("recipes"),
    journal: count("journal"),
    faqs: { total: Number(faqs?.n ?? 0), hidden: Number(faqs?.hidden ?? 0) },
    files: { total: Number(files?.n ?? 0), bytes: Number(files?.bytes ?? 0) },
    recent: recent.map((r) => ({ ...toRow(r), what: KIND_WORDS[r.kind as PageKind], href: `${PAGE_AREAS[areaOf(r.kind as PageKind)].path}/${r.group_id}`, by: r.changed_by ? String(r.changed_by) : null })),
    toRead: toRead.map(toRow),
  };
}

export { indiaDay };
