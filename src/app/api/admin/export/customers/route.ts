import type { NextRequest } from "next/server";
import { customerFilter, placesOf } from "@/lib/admin/customers";
import { todayIST } from "@/lib/admin/date-range";
import { logAdminAction } from "@/lib/audit";
import { getStaffAccess } from "@/lib/auth/session";
import { csvResponse, rupees, toCsv } from "@/lib/csv";
import { getUserDb } from "@/lib/db/client";
import { hasEmail } from "@/lib/orders/contact";
import { pluralize } from "@/lib/utils";

export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Kolkata" });
const on = (value: string | null) => (value ? day.format(new Date(value)) : "");
const PART = 1000;

/** The filtered customers as a spreadsheet, one line each. */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  const db = await getUserDb();
  if (!db || !access?.permissions.has("customers.read")) return new Response("Not allowed", { status: 403 });
  const filter = customerFilter(Object.fromEntries(request.nextUrl.searchParams));
  const lines: unknown[][] = [];
  for (let from = 0; from < 50 * PART; from += PART) {
    const { data, error } = await db.rpc("admin_customers", { ...filter, p_limit: PART, p_offset: from });
    if (error) throw error;
    const rows = data ?? [];
    const places = await placesOf(rows.map((r) => r.email));
    for (const c of rows) {
      lines.push([c.full_name, hasEmail(c.email) ? c.email : "", c.phone, places.get(c.email) ?? "", c.is_registered ? "yes" : "no", c.is_subscribed ? "yes" : "no", c.orders_count, rupees(c.total_spent_paise), on(c.last_order_at), on(c.created_at), c.tags.join(", ")]);
    }
    if (rows.length < PART) break;
  }
  await logAdminAction({ action: "customer.export", entityType: "customer", entityId: null, summary: `Exported ${pluralize(lines.length, "customer")}` });
  return csvResponse(`customers-${todayIST()}.csv`, toCsv(["Name", "Email", "Phone", "Place", "Has an account", "Gets news by email", "Orders", "Spent", "Last order", "Customer since", "Tags"], lines));
}
