import { NextResponse } from "next/server";
import { z } from "zod";
import { trackVisit } from "@/lib/analytics/visits";
import { markCheckoutReached } from "@/lib/commerce/cart";
import { logError } from "@/lib/monitoring";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/security/request";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  path: z.string().max(300).regex(/^\//),
  referrer: z.string().max(600).nullish(),
  utmSource: z.string().max(80).nullish(),
  campaign: z.string().max(80).nullish(),
});

/** Counts a page view (see lib/analytics/visits.ts). Always answers "nothing to say". */
export async function POST(request: Request) {
  const done = new NextResponse(null, { status: 204 });
  if (!isSameOrigin(request)) return done;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || /^\/(admin|login|setup|api|preview)\b/.test(parsed.data.path)) return done;
  if (!(await checkRateLimit("visit", await getClientIp()))) return done;
  const path = parsed.data.path.split(/[?#]/)[0]!;
  // Order pages carry a private number: only the kind of page is counted.
  const counted = path.replace(/^\/(orders|track|invoice|pay|account)\/.+/, "/$1");
  if (path === "/checkout") await markCheckoutReached().catch((e) => logError("visit.checkout", e));
  await trackVisit(path.startsWith("/products/") ? "product" : path === "/checkout" ? "checkout" : "view", { ...parsed.data, path: counted });
  return done;
}
