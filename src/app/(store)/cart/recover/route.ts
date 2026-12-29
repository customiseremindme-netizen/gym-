import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { CART_COOKIE } from "@/lib/commerce/cart";
import { getServiceDb } from "@/lib/db/client";
import { getClientIp } from "@/lib/security/request";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sha256Hex } from "@/lib/security/tokens";
import { getRequestSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

/** The link in a "you left something in your basket" email: brings that basket back on this device. */
export async function GET(request: Request) {
  const site = await getRequestSiteUrl();
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const db = getServiceDb();
  if (!db || !/^[A-Za-z0-9_-]{20,80}$/.test(token) || !(await checkRateLimit("cart", await getClientIp()))) return NextResponse.redirect(`${site}/cart`);
  const { data: cartId } = await db.rpc("find_cart_by_link", { p_token_hash: sha256Hex(token) });
  if (!cartId) return NextResponse.redirect(`${site}/cart`);
  const { data: cart } = await db.from("carts").select("user_id").eq("id", cartId).maybeSingle();
  // A basket that belongs to an account opens only for that account.
  if (cart?.user_id) return NextResponse.redirect((await getSessionUser())?.id === cart.user_id ? `${site}/checkout` : `${site}/login?next=/checkout`);
  (await cookies()).set(CART_COOKIE, cartId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && process.env.ALLOW_TEST_OVERRIDES !== "1", path: "/", maxAge: 60 * 60 * 24 * 60 });
  return NextResponse.redirect(`${site}/checkout`);
}
