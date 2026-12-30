import "server-only";
import { cleanContent, type SectionDraft } from "@/lib/cms/section-draft";
import { isSectionType } from "@/lib/cms/sections";
import { getReadyPool } from "@/lib/db/install";
import type { Tables } from "@/lib/db/database.types";
import { all, decode, draftMarkOf, one } from "@/lib/db/rpc/helpers";
import { oldAddress } from "@/lib/redirect-rules";
import { like, pageOf, param, type SearchParams } from "./params";
import { pick } from "./pick";
import type { PickItem } from "./pick-types";

export type Homepage = {
  draft: SectionDraft[];
  /** What visitors see (hidden sections included). */
  live: SectionDraft[];
  /** Stands for this exact draft, so two people can't overwrite each other unnoticed. */
  mark: string;
  changed: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The homepage as it is being edited, and as visitors see it. */
export async function loadHomepage(): Promise<Homepage> {
  const rows = await all(
    await getReadyPool(),
    "SELECT s.*, p.full_name AS editor, p.email AS editor_email FROM cms_sections s LEFT JOIN profiles p ON p.id = s.updated_by WHERE s.page = 'home' ORDER BY s.sort_order, s.`key`",
  );
  const of = (state: string) => rows.filter((r) => r.state === state && isSectionType(String(r.type)));
  const read = (state: string): SectionDraft[] =>
    of(state).map((r) => {
      const row = decode<Tables<"cms_sections">>("cms_sections", r)!;
      const type = row.type as SectionDraft["type"];
      return { key: row.key, type, visible: row.is_visible, content: cleanContent(type, row.content) };
    });
  const draft = read("draft");
  const live = read("published");
  const first = of("published")[0];
  return {
    draft,
    live,
    mark: draftMarkOf(rows.filter((r) => r.state === "draft").map((r) => String(r.id))),
    changed: !same(draft, live),
    publishedAt: first ? decode<Tables<"cms_sections">>("cms_sections", first)!.published_at : null,
    publishedBy: first?.editor || first?.editor_email ? String(first.editor || first.editor_email) : null,
  };
}

// ---- Redirects ----

export const REDIRECT_SORTS = [
  { value: "new", label: "Newest first" },
  { value: "old", label: "Oldest first" },
  { value: "used", label: "Used most" },
  { value: "used-low", label: "Used least" },
  { value: "from", label: "Old address, A to Z" },
  { value: "from-za", label: "Old address, Z to A" },
];
const REDIRECT_ORDER: Record<string, string> = { new: "created_at DESC, id", old: "created_at, id", used: "hits DESC, created_at DESC", "used-low": "hits, created_at DESC", from: "from_path", "from-za": "from_path DESC" };

export type RedirectRow = {
  id: string;
  from: string;
  to: string;
  hits: number;
  addedAt: string;
  /** The page it leads to, by name. */
  target: PickItem | null;
  /** A page still answers at the old address, so nobody is sent on. */
  waiting: boolean;
};

export async function loadRedirects(params: SearchParams) {
  const pool = await getReadyPool();
  const { page, size, offset } = pageOf(params);
  const q = param(params, "q");
  const where = q ? "WHERE from_path LIKE ? OR to_path LIKE ?" : "";
  const values = q ? [like(q), like(q)] : [];
  const [rows, count, any, editing] = await Promise.all([
    all(pool, `SELECT * FROM redirects ${where} ORDER BY ${REDIRECT_ORDER[param(params, "sort")] ?? REDIRECT_ORDER.new} LIMIT ${size} OFFSET ${offset}`, values),
    one(pool, `SELECT COUNT(*) AS n FROM redirects ${where}`, values),
    one(pool, "SELECT COUNT(*) AS n FROM redirects"),
    one(pool, "SELECT * FROM redirects WHERE id = ?", [param(params, "edit")]),
  ]);
  const read = (r: (typeof rows)[number]) => decode<Tables<"redirects">>("redirects", r)!;
  const list = [...rows, ...(editing ? [editing] : [])].map(read);
  const places = await pick("links", { ids: [...new Set(list.flatMap((r) => [r.from_path, oldAddress(r.to_path)]))] });
  const show = (r: Tables<"redirects">): RedirectRow => ({
    id: r.id,
    from: r.from_path,
    to: r.to_path,
    hits: r.hits,
    addedAt: r.created_at,
    target: r.to_path.startsWith("/") ? (places.find((p) => p.id === oldAddress(r.to_path)) ?? null) : null,
    waiting: places.some((p) => p.id === r.from_path && !p.badge),
  });
  return { rows: rows.map(read).map(show), editing: editing ? show(read(editing)) : null, total: Number(count?.n ?? 0), any: Number(any?.n ?? 0), page, size };
}
