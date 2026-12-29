import { NextResponse } from "next/server";
import { z } from "zod";
import { toggleWishlist } from "@/lib/wishlist";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security/request";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ productId: z.uuid(), save: z.boolean() });

/** Saves or removes a product from the visitor's list. Answers with the new list. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, message: "Please refresh the page and try again." }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, message: "We couldn't read that." }, { status: 400 });
  if (!(await checkRateLimit("wishlist", await getClientIp()))) return NextResponse.json({ ok: false, message: "Please slow down a little." }, { status: 429 });
  return NextResponse.json(await toggleWishlist(parsed.data.productId, parsed.data.save), { headers: { "cache-control": "private, no-store" } });
}
