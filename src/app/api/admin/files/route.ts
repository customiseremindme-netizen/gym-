import { NextResponse, type NextRequest } from "next/server";
import { loadPictures } from "@/lib/admin/files";
import { getStaffAccess } from "@/lib/auth/session";
import { logError } from "@/lib/monitoring";

const SIZE = 48;

/** The picture library behind every picture field. */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  if (!access) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  if (!access.permissions.has("media.write") && !access.permissions.has("products.write")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const params = request.nextUrl.searchParams;
  const page = Math.min(500, Math.max(1, Math.trunc(Number(params.get("page")) || 1)));
  try {
    const { pictures, total } = await loadPictures({ q: (params.get("q") ?? "").slice(0, 80), limit: SIZE, offset: (page - 1) * SIZE });
    return NextResponse.json({ pictures, more: page * SIZE < total }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("admin.files", error);
    return NextResponse.json({ error: "Could not load the pictures" }, { status: 500 });
  }
}
