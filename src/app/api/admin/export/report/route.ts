import type { NextRequest } from "next/server";
import { resolveRange } from "@/lib/admin/date-range";
import { isReportType, loadReport, mayRead, reportInfo, sortReport } from "@/lib/admin/reports";
import { logAdminAction } from "@/lib/audit";
import { getStaffAccess } from "@/lib/auth/session";
import { csvResponse, rupees, toCsv } from "@/lib/csv";
import { getUserDb } from "@/lib/db/client";

export const dynamic = "force-dynamic";

const time = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" });

/** A report as a spreadsheet: the same rows as on the page, with money in rupees. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const type = params.get("type");
  const access = await getStaffAccess();
  if (!isReportType(type)) return new Response("Unknown report", { status: 404 });
  if (!access || !mayRead(type, access.permissions)) return new Response("Not allowed", { status: 403 });
  const range = resolveRange(Object.fromEntries(params));
  const { columns, rows } = sortReport(await loadReport((await getUserDb())!, type, range), params.get("sort"));
  const lines = rows.map((r) =>
    r.map((value, i) => {
      const { kind } = columns[i]!;
      if (value === null) return "";
      if (kind === "money") return rupees(Number(value));
      if (kind === "percent") return Math.round(Number(value) * 10) / 10;
      return kind === "time" ? time.format(new Date(String(value))) : value;
    }),
  );
  const info = reportInfo(type);
  await logAdminAction({ action: "report.export", entityType: "report", entityId: type, summary: `Exported the report "${info.label}"${info.now ? "" : `, ${range.fromStr} to ${range.toStr}`}` });
  const heads = columns.map((c) => (c.kind === "money" ? `${c.label} (₹)` : c.kind === "percent" ? `${c.label} (%)` : c.label));
  return csvResponse(`${type}-${info.now ? range.toStr : `${range.fromStr}-to-${range.toStr}`}.csv`, toCsv(heads, lines));
}
