import type { NextRequest } from "next/server";
import { todayIST } from "@/lib/admin/date-range";
import { categoryChoices, loadDrafts, productSort, productWhere } from "@/lib/admin/products";
import { logAdminAction } from "@/lib/audit";
import { getStaffAccess } from "@/lib/auth/session";
import { csvResponse, toCsv } from "@/lib/csv";
import { getReadyPool } from "@/lib/db/install";
import { all } from "@/lib/db/rpc/helpers";
import { EXAMPLE_PRODUCTS } from "@/lib/products/example";
import { SHEET_COLUMNS, sheetLines } from "@/lib/products/spreadsheet";
import { getRequestSiteUrl } from "@/lib/site-url";
import { pluralize } from "@/lib/utils";

export const dynamic = "force-dynamic";

const heads = SHEET_COLUMNS.map((c) => c.label);

/** The filtered (or ticked) products as a spreadsheet: one line per pack. The import reads the same file. */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  if (!access?.permissions.has("products.read")) return new Response("Not allowed", { status: 403 });
  const params = Object.fromEntries(request.nextUrl.searchParams);
  if (params.example) return csvResponse("example-products.csv", toCsv(heads, EXAMPLE_PRODUCTS.flatMap(({ category, ...p }) => sheetLines(p, category, ""))));

  const pool = await getReadyPool();
  const where = productWhere(params);
  const [found, categories, site] = await Promise.all([
    all(pool, `SELECT p.id FROM products p WHERE ${where.sql} ORDER BY ${productSort(params)}, p.id LIMIT 10000`, where.values),
    categoryChoices(),
    getRequestSiteUrl(),
  ]);
  const names = new Map(categories.map((c) => [c.id, c.parent ? `${c.parent} > ${c.name}` : c.name]));
  const ids = found.map((r) => String(r.id));
  const lines: string[][] = [];
  for (let i = 0; i < ids.length; i += 200) for (const { draft } of await loadDrafts(ids.slice(i, i + 200))) lines.push(...sheetLines(draft, names.get(draft.category_id) ?? "", site));

  // Purchase prices only for people who may change products.
  const cost = SHEET_COLUMNS.findIndex((c) => c.key === "cost");
  if (!access.permissions.has("products.write")) for (const line of lines) line[cost] = "";
  await logAdminAction({ action: "product.export", entityType: "product", summary: `Exported ${pluralize(ids.length, "product")} as a file` });
  return csvResponse(`products-${todayIST()}.csv`, toCsv(heads, lines));
}
