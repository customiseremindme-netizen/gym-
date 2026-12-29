/** Automatic database setup on a real server, from an empty database. */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runDataMigrations } from "@/lib/db/data-migrations";
import { buildInitialData, DEMO_PRODUCTS } from "@/lib/db/data/seed";
import { installSchema } from "@/lib/db/install";
import { TABLES } from "@/lib/db/schema";
import { count, emptyDatabase, rows, url } from "./test-db";

describe.skipIf(!url)("automatic database setup", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = await emptyDatabase();
  });
  afterAll(() => pool?.end());

  const forgetSchema = () => pool.query("UPDATE schema_meta SET `value` = 'old' WHERE `key` = 'schema_fingerprint'");

  it("creates every table and the starter shop on first start", async () => {
    expect(await installSchema(pool)).toMatchObject({ migrated: true, seeded: true });
    const tables = await rows<{ t: string }>(pool, "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()");
    expect(tables.map((r) => r.t).sort()).toEqual(Object.keys(TABLES).sort());
    for (const [table, expected] of Object.entries(buildInitialData())) expect([table, await count(pool, table)]).toEqual([table, expected.length]);
    expect(await count(pool, "products", "is_demo = 1 AND status = 'published'")).toBe(DEMO_PRODUCTS.length);
  });

  it("never claims anything about the sample products that hasn't been checked", async () => {
    expect(await count(pool, "products", "JSON_LENGTH(claims) > 0 OR JSON_LENGTH(certifications) > 0 OR shelf_life_approved = 1")).toBe(0);
    expect(await count(pool, "reviews")).toBe(0);
    expect(await count(pool, "orders")).toBe(0);
  });

  it("does nothing on the next start", async () => {
    expect(await installSchema(pool)).toEqual({ migrated: false, seeded: false, dataFixes: [] });
  });

  it("can run from several servers at the same time", async () => {
    await forgetSchema();
    const results = await Promise.all([installSchema(pool), installSchema(pool), installSchema(pool)]);
    expect(results.filter((r) => r.migrated).length).toBe(1);
  });

  it("adds a missing column without touching data", async () => {
    const before = await count(pool, "products");
    await pool.query("ALTER TABLE products DROP COLUMN og_image_url");
    await forgetSchema();
    expect((await installSchema(pool)).migrated).toBe(true);
    const cols = await rows(pool, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'og_image_url'");
    expect(cols.length).toBe(1);
    expect(await count(pool, "products")).toBe(before);
  });

  it("does not load the starter shop again after the owner deletes it", async () => {
    await pool.query("DELETE FROM faqs");
    await forgetSchema();
    await installSchema(pool);
    expect(await count(pool, "faqs")).toBe(0);
  });

  it("runs each data fix once and undoes a failed one", async () => {
    const conn = await pool.getConnection();
    const done = new Set<string>();
    const mark = async (id: string) => void done.add(id);
    let runs = 0;
    const steps = [{ id: "one", description: "", run: async () => void runs++ }];
    expect(await runDataMigrations(conn, done, mark, steps)).toEqual(["one"]);
    expect(await runDataMigrations(conn, done, mark, steps)).toEqual([]);
    expect(runs).toBe(1);
    const broken = [{ id: "two", description: "", run: async (c: typeof conn) => { await c.query("DELETE FROM categories WHERE parent_id IS NOT NULL"); throw new Error("stop"); } }];
    const before = await count(pool, "categories");
    await expect(runDataMigrations(conn, done, mark, broken)).rejects.toThrow("stop");
    expect(await count(pool, "categories")).toBe(before);
    expect(done.has("two")).toBe(false);
    conn.release();
  });
});
