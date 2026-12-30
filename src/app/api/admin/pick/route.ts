import { NextResponse, type NextRequest } from "next/server";
import { isPickKind, mayPick, pick } from "@/lib/admin/pick";
import { getStaffAccess } from "@/lib/auth/session";
import { logError } from "@/lib/monitoring";

/** Search behind the admin's pickers (choose products, categories, customers …). */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  if (!access) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  const params = request.nextUrl.searchParams;
  const kind = params.get("kind") ?? "";
  if (!isPickKind(kind)) return NextResponse.json({ error: "Unknown list" }, { status: 400 });
  if (!mayPick(kind, access.permissions)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const ids = (params.get("ids") ?? "").split(",").filter((id) => id && id.length <= 254).slice(0, 250);
  try {
    return NextResponse.json({ items: await pick(kind, { q: (params.get("q") ?? "").slice(0, 80), ids }) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("admin.pick", error, { kind });
    return NextResponse.json({ error: "Could not load the list" }, { status: 500 });
  }
}
