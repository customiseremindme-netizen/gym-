import { NextResponse } from "next/server";
import { setCartCode } from "@/lib/commerce/cart";
import { loadDiscountByCode } from "@/lib/commerce/checkout";
import { normalizeCode } from "@/lib/commerce/discounts";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import { getRequestSiteUrl } from "@/lib/site-url";
import { isSafeInternalPath } from "@/lib/validation/common";

export const dynamic = "force-dynamic";

/** Links for posts and messages: /discount/DIWALI10?to=/collections/gifts puts the code into the basket and opens the page. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const query = new URL(request.url).searchParams;
  const wanted = query.get("to") ?? "";
  const to = new URL(isSafeInternalPath(wanted) ? wanted : "/shop", await getRequestSiteUrl());
  // Campaign marks like utm_source stay with the visitor.
  for (const [key, value] of query) if (key !== "to") to.searchParams.set(key, value);
  to.searchParams.set("offer", "over");
  if (await checkRateLimit("code", await getClientIp())) {
    const discount = await loadDiscountByCode(decodeURIComponent((await params).code).slice(0, 40));
    const now = new Date();
    if (discount?.code && discount.is_active && (!discount.starts_at || new Date(discount.starts_at) <= now) && (!discount.ends_at || new Date(discount.ends_at) > now)) {
      await setCartCode(normalizeCode(discount.code));
      to.searchParams.set("offer", discount.code);
    }
  }
  return NextResponse.redirect(to);
}
