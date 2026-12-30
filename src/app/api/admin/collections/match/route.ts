import { NextResponse, type NextRequest } from "next/server";
import { getStaffAccess } from "@/lib/auth/session";
import { parseRules } from "@/lib/commerce/collections";
import { bestVariant, getRuleMatches } from "@/lib/data/catalog";
import { logError } from "@/lib/monitoring";
import { ruleProblem } from "@/lib/products/shelves";

/** The products that a set of rules finds right now, while the rules are being written. */
export async function GET(request: NextRequest) {
  const access = await getStaffAccess();
  if (!access) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  if (!access.permissions.has("products.read")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const params = request.nextUrl.searchParams;
  try {
    const rules = parseRules(JSON.parse((params.get("rules") ?? "[]").slice(0, 8000))).filter((r) => !ruleProblem(r));
    const found = await getRuleMatches(rules, params.get("mode") === "any" ? "any" : "all", (params.get("sort") ?? "").slice(0, 20));
    const items = found.slice(0, 12).map((p) => ({ id: p.id, title: p.title, image: p.image?.url ?? null, price: bestVariant(p).pricePaise }));
    return NextResponse.json({ total: found.length, items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("admin.collections.match", error);
    return NextResponse.json({ error: "Could not check the rules" }, { status: 400 });
  }
}
