import { NextResponse } from "next/server";
import { getStaffAccess } from "@/lib/auth/session";
import { getAdminAlerts } from "@/lib/admin/alerts";

/** What is waiting for staff. The admin asks once a minute, so new orders show up by themselves. */
export async function GET() {
  const access = await getStaffAccess();
  if (!access) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  return NextResponse.json(await getAdminAlerts(access.permissions), { headers: { "Cache-Control": "no-store" } });
}
