import type { NextRequest } from "next/server";
import { todayIST } from "@/lib/admin/date-range";
import { loadBatches, loadStock } from "@/lib/admin/stock";
import { logAdminAction } from "@/lib/audit";
import { getStaffAccess } from "@/lib/auth/session";
import { csvResponse, toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

/** The filtered inventory (or its batches) as a spreadsheet. */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  if (!access?.permissions.has("inventory.read")) return new Response("Not allowed", { status: 403 });
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const batches = params.view === "batches";
  const csv = batches
    ? toCsv(
        ["Batch", "Product", "Pack", "Packs received", "Received on", "Packed on", "Best before", "Origin", "Lab report", "Note"],
        (await loadBatches({ ...params, page: "1" }, 10_000)).rows.map((b) => [b.draft.batch_code, b.product, b.pack, b.received, b.receivedAt.slice(0, 10), b.draft.made_on, b.draft.best_before, b.draft.origin, b.draft.report_url, b.draft.note]),
      )
    : toCsv(
        ["Product", "Pack", "SKU", "On the shelf", "In orders", "Can be sold", "Customers waiting"],
        (await loadStock({ ...params, page: "1" }, 10_000)).rows.map((r) => [r.product, r.pack, r.sku, r.tracked ? Math.max(0, r.available + r.inOrders) : "Not counted", r.inOrders, r.tracked ? r.available : "Always", r.waiting]),
      );
  await logAdminAction({ action: "stock.export", entityType: "variant", entityId: null, summary: batches ? "Downloaded the batches" : "Downloaded the inventory" });
  return csvResponse(`${batches ? "batches" : "inventory"}-${todayIST()}.csv`, csv);
}
