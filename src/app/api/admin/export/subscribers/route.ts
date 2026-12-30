import type { NextRequest } from "next/server";
import { sourceLabel, subscriberWhere } from "@/lib/admin/customers";
import { todayIST } from "@/lib/admin/date-range";
import { logAdminAction } from "@/lib/audit";
import { getStaffAccess } from "@/lib/auth/session";
import { csvResponse, toCsv } from "@/lib/csv";
import { getReadyPool } from "@/lib/db/install";
import { all, decode } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import { getRequestSiteUrl } from "@/lib/site-url";
import { pluralize } from "@/lib/utils";

export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Kolkata" });
const on = (value: string | null) => (value ? day.format(new Date(value)) : "");

/** The mailing list as a spreadsheet, with the unsubscribe link every newsletter must carry. */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  if (!access?.permissions.has("marketing.write")) return new Response("Not allowed", { status: 403 });
  const where = subscriberWhere(Object.fromEntries(request.nextUrl.searchParams));
  const [rows, site] = await Promise.all([all(await getReadyPool(), `SELECT * FROM subscribers WHERE ${where.sql} ORDER BY ${where.sort}, id LIMIT 50000`, where.values), getRequestSiteUrl()]);
  const lines = rows.map((r) => {
    const s = decode<Tables<"subscribers">>("subscribers", r)!;
    return [s.email, s.status, on(s.consent_at), s.consent_text, sourceLabel(s.source), on(s.unsubscribed_at), `${site}/newsletter/unsubscribe?token=${s.unsubscribe_token}`];
  });
  await logAdminAction({ action: "subscriber.export", entityType: "subscriber", entityId: null, summary: `Exported ${pluralize(rows.length, "address", "addresses")} of the mailing list` });
  return csvResponse(`subscribers-${todayIST()}.csv`, toCsv(["Email", "Status", "Agreed on", "Agreed to", "Signed up at", "Left on", "Unsubscribe link"], lines));
}
