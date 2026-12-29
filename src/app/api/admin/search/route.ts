import { NextResponse, type NextRequest } from "next/server";
import { searchAdmin } from "@/lib/admin/alerts";
import { getStaffAccess } from "@/lib/auth/session";

/** The search box in the admin's top bar. */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  if (!access) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  return NextResponse.json({ groups: await searchAdmin(request.nextUrl.searchParams.get("q") ?? "", access.permissions) }, { headers: { "Cache-Control": "no-store" } });
}
