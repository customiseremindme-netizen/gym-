import "server-only";
import { storefrontCache } from "@/lib/cache";
import type { Tables } from "@/lib/db/database.types";
import { getReadyPool } from "@/lib/db/install";
import { all, decode } from "@/lib/db/rpc/helpers";
import { describeDiscount, evaluateDiscount, fitsLine, type DiscountLine } from "./discounts";
import type { DiscountRow } from "./types";

/** Offers the owner chose to show in the shop: on the products they are for, and in the basket. */

export type ShopOffer = { id: string; /** null = applies by itself */ code: string | null; title: string; text: string | null };
export type BasketOffer = ShopOffer & { /** What is still missing (null = can be used now). */ missing: string | null };

const load = storefrontCache(
  "offers",
  async (): Promise<DiscountRow[]> => {
    const rows = await all(
      await getReadyPool(),
      `SELECT d.* FROM discounts d
        WHERE d.is_active = 1 AND d.show_on_site = 1 AND d.eligibility <> 'tags' AND (d.ends_at IS NULL OR d.ends_at > UTC_TIMESTAMP(3))
          AND (d.usage_limit IS NULL OR d.usage_limit > (SELECT COUNT(*) FROM discount_usages u WHERE u.discount_id = d.id AND u.status IN ('reserved', 'used')))
        ORDER BY d.created_at DESC LIMIT 12`,
    );
    return rows.map((r) => decode<Tables<"discounts">>("discounts", r)!);
  },
  [],
);

const running = async (now: Date) => (await load()).filter((d) => (!d.starts_at || new Date(d.starts_at) <= now) && (!d.ends_at || new Date(d.ends_at) > now));

function toOffer(d: DiscountRow): ShopOffer {
  const text = `${describeDiscount(d)}${d.eligibility === "first_order" ? ", on your first order" : ""}`;
  return { id: d.id, code: d.method === "code" ? d.code : null, title: d.title, text: d.title.toLowerCase().includes(text.toLowerCase()) ? null : text };
}

/** Offers a product counts for. */
export async function offersFor(product: Pick<DiscountLine, "productId" | "categoryIds" | "collectionIds">): Promise<ShopOffer[]> {
  return (await running(new Date())).filter((d) => fitsLine(d, product)).map(toOffer);
}

/** Offers for this basket that aren't in use yet, with what is still missing. */
export async function offersInBasket(lines: DiscountLine[], inUse: ReadonlySet<string>): Promise<BasketOffer[]> {
  const now = new Date();
  const out: BasketOffer[] = [];
  for (const d of await running(now)) {
    if (inUse.has(d.id) || !lines.some((l) => fitsLine(d, l))) continue;
    const answer = evaluateDiscount(d, lines, { now, customerTags: [], isFirstOrder: null });
    // One that applies by itself and is complete lost against a better one: nothing to tell.
    if (answer.ok && d.method === "automatic") continue;
    out.push({ ...toOffer(d), missing: answer.ok ? null : answer.reason });
  }
  return out;
}
