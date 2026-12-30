import { NextResponse } from "next/server";
import { getStaffAccess } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { logError } from "@/lib/monitoring";

export const dynamic = "force-dynamic";

/** What is happening in the shop right now, asked for every few seconds by the live view. */
export async function GET() {
  const access = await getStaffAccess();
  if (!access?.permissions.has("reports.view")) return NextResponse.json({ error: "Not allowed" }, { status: access ? 403 : 401 });
  const { data, error } = await (await getUserDb())!.rpc("report_live");
  if (error) {
    logError("admin.live", error);
    return NextResponse.json({ error: "Could not load the figures" }, { status: 500 });
  }
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
