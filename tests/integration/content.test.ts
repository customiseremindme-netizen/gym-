/** Pages, recipes and posts against a real database: what visitors see, and when. */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { installSchema } from "@/lib/db/install";
import { emptyDatabase, rows, url } from "./test-db";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => undefined, revalidatePath: () => undefined }));

const { getPublicDb, requireServiceDb } = await import("@/lib/db/client");
const { save_page } = await import("@/lib/db/rpc/content");

const PAGE = { kind: "page", slug: "our-farmers", title: "Our farmers", excerpt: null, body_md: "First text", tags: [], data: {}, requires_owner_review: false, published_at: null };

describe.skipIf(!url)("pages", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = await emptyDatabase();
    await installSchema(pool);
  });
  afterAll(() => pool?.end());

  const seen = async (slug: string) => (await getPublicDb()!.from("cms_pages").select("title, body_md").eq("slug", slug)).data ?? [];
  const save = async (id: string | null, page: Record<string, unknown>, show: "yes" | "no" | "later") => {
    const { data, error } = await requireServiceDb().rpc("save_page", { p_id: id as never, p_page: page as never, p_show: show });
    if (error) throw new Error(error.message);
    return String(data);
  };

  it("shows a page only once it is published, and keeps later changes aside", async () => {
    const id = await save(null, PAGE, "no");
    expect(await seen("our-farmers")).toEqual([]);
    await save(id, PAGE, "yes");
    expect((await seen("our-farmers")).map((p) => p.body_md)).toEqual(["First text"]);
    await save(id, { ...PAGE, body_md: "Second text" }, "later");
    expect((await seen("our-farmers")).map((p) => p.body_md)).toEqual(["First text"]);
    await requireServiceDb().rpc("publish_cms_page", { p_group_id: id });
    expect((await seen("our-farmers")).map((p) => p.body_md)).toEqual(["Second text"]);
    await save(id, { ...PAGE, body_md: "Third text" }, "later");
    await requireServiceDb().rpc("discard_cms_page", { p_group_id: id });
    expect(await rows(pool, "SELECT state, body_md FROM cms_pages WHERE group_id = ? ORDER BY state", [id])).toEqual([
      { state: "draft", body_md: "Second text" },
      { state: "published", body_md: "Second text" },
    ]);
  });

  it("waits for the day of a planned post", async () => {
    const inThreeDays = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const id = await save(null, { ...PAGE, kind: "post", slug: "harvest-diary", published_at: inThreeDays }, "yes");
    expect(await seen("harvest-diary")).toEqual([]);
    // Taking the day away shows it now, and it keeps that day from then on.
    await save(id, { ...PAGE, kind: "post", slug: "harvest-diary" }, "yes");
    expect(await seen("harvest-diary")).toHaveLength(1);
    const day = async () => (await rows<{ published_at: string }>(pool, "SELECT published_at FROM cms_pages WHERE group_id = ? AND state = 'published'", [id]))[0]!.published_at;
    const first = await day();
    await save(id, { ...PAGE, kind: "post", slug: "harvest-diary", title: "Harvest diary" }, "yes");
    expect(await day()).toBe(first);
  });

  it("sends visitors on when an address changes, and never gives two pages the same one", async () => {
    const id = await save(null, { ...PAGE, slug: "growers" }, "yes");
    await save(id, { ...PAGE, slug: "growers-we-work-with" }, "yes");
    expect(await rows(pool, "SELECT from_path, to_path FROM redirects WHERE from_path = '/pages/growers'")).toEqual([{ from_path: "/pages/growers", to_path: "/pages/growers-we-work-with" }]);
    await expect(save(null, { ...PAGE, slug: "growers-we-work-with" }, "yes")).rejects.toThrow("SLUG_TAKEN");
  });

  it("is only for staff who may write content", async () => {
    await expect(save_page({ kind: "anon" } as never, { p_page: PAGE, p_show: "yes" }, pool)).rejects.toThrow();
    expect((await getPublicDb()!.from("cms_pages").insert({ ...PAGE, slug: "intruder" } as never)).error).toBeTruthy();
  });
});
