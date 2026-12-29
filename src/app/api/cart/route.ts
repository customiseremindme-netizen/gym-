import { after, NextResponse } from "next/server";
import { z } from "zod";
import { addManyToCart, buildCartView, CartError, changeCartItem, getCartView, setCartCode } from "@/lib/commerce/cart";
import { normalizeCode } from "@/lib/commerce/discounts";
import { trackVisit } from "@/lib/analytics/visits";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security/request";
import { logError } from "@/lib/monitoring";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "private, no-store" };

const bodySchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set"), variantId: z.uuid(), quantity: z.number().int().min(0).max(99) }),
  z.object({ op: z.literal("add"), variantId: z.uuid(), quantity: z.number().int().min(1).max(99) }),
  z.object({ op: z.literal("many"), items: z.array(z.object({ variantId: z.uuid(), quantity: z.number().int().min(1).max(99) })).min(1).max(30) }),
  z.object({ op: z.literal("code"), code: z.string().trim().max(40).nullable() }),
]);

/** What is in this visitor's basket. */
export async function GET() {
  return NextResponse.json({ ok: true, cart: await getCartView() }, { headers: NO_STORE });
}

/** Changes the basket and answers with the whole basket, priced by the server. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, message: "Please refresh the page and try again." }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, message: "We couldn't read that. Please refresh the page." }, { status: 400 });
  const body = parsed.data;
  const ip = await getClientIp();
  if (!(await checkRateLimit(body.op === "code" ? "code" : "cart", ip))) {
    return NextResponse.json({ ok: false, message: "That was a lot of changes at once. Please wait a moment." }, { status: 429 });
  }
  try {
    if (body.op === "code") {
      const cart = await buildCartView(await setCartCode(body.code ? normalizeCode(body.code) : null));
      return NextResponse.json({ ok: !cart.codeError, cart, message: cart.codeError }, { headers: NO_STORE });
    }
    if (body.op === "many") {
      const { cart, skipped } = await addManyToCart(body.items);
      const added = body.items.length - skipped;
      if (added) after(() => trackVisit("cart"));
      return NextResponse.json(
        { ok: added > 0, cart, message: added === 0 ? "None of these are in stock right now." : skipped ? `${skipped} ${skipped === 1 ? "item isn't" : "items aren't"} in stock and ${skipped === 1 ? "was" : "were"} left out.` : null },
        { headers: NO_STORE },
      );
    }
    const { cart, message } = await changeCartItem({ variantId: body.variantId, quantity: body.quantity, mode: body.op });
    if (body.quantity > 0) after(() => trackVisit("cart"));
    return NextResponse.json({ ok: true, cart, message }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof CartError) return NextResponse.json({ ok: false, message: error.message, cart: await getCartView().catch(() => undefined) }, { headers: NO_STORE });
    logError("api.cart", error);
    return NextResponse.json({ ok: false, message: "We couldn't change your basket. Please try again." }, { status: 500 });
  }
}
