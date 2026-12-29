import "server-only";
import { headers } from "next/headers";
import { getServiceDb } from "@/lib/db/client";
import { getClientIp } from "@/lib/security/request";
import { sha256Hex } from "@/lib/security/tokens";
import { logError } from "@/lib/monitoring";
import { todayIST } from "@/lib/admin/date-range";
import { deviceOf, looksLikeBot, visitSource } from "./source";

export type VisitStep = "view" | "product" | "cart" | "checkout" | "order";

/**
 * Counts a visit for Analytics in the admin. A visitor is a scrambled code that
 * changes every day, so nobody can be followed from one day to the next and no
 * internet address is stored. Never throws and never holds a page up.
 */
export async function trackVisit(step: VisitStep, page: { path?: string; referrer?: string | null; utmSource?: string | null; campaign?: string | null } = {}): Promise<void> {
  try {
    const h = await headers();
    const agent = h.get("user-agent") ?? "";
    if (looksLikeBot(agent) && process.env.ALLOW_TEST_OVERRIDES !== "1") return;
    const secret = process.env.DB_PASSWORD || process.env.DATABASE_URL || "visits";
    const visitor = sha256Hex(`${todayIST()}|${secret}|${await getClientIp()}|${agent}`).slice(0, 24);
    await getServiceDb()?.rpc("track_visit", {
      p_visitor: visitor,
      p_step: step,
      p_path: page.path ?? "",
      p_source: visitSource({ referrer: page.referrer, utmSource: page.utmSource, ownHost: h.get("host") }),
      p_device: deviceOf(agent),
      p_campaign: page.campaign ?? "",
    });
  } catch (error) {
    logError("visits.track", error);
  }
}
