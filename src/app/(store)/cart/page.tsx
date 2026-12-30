import type { Metadata } from "next";
import { getCartView } from "@/lib/commerce/cart";
import { getCatalog } from "@/lib/data/catalog";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getPublicSettings } from "@/lib/settings";
import { CartPage } from "@/components/cart/cart-page";
import { ProductRail } from "@/components/product/product-rail";

export const metadata: Metadata = { title: "Basket", robots: { index: false } };

/** Small, popular things people forget, that aren't in the basket yet. */
async function suggestions() {
  const [cart, catalog] = await Promise.all([getCartView(), getCatalog()]);
  const inside = new Set(cart.lines.map((l) => l.productId));
  const categories = new Set(catalog.filter((p) => inside.has(p.id)).flatMap((p) => p.categoryIds));
  return catalog
    .filter((p) => !inside.has(p.id) && p.variants.some((v) => v.available > 0))
    .map((p) => ({ p, score: p.sold * 2 + (p.featured ? 6 : 0) + (p.categoryIds.some((id) => categories.has(id)) ? 5 : 0) - Math.min(...p.variants.map((v) => v.pricePaise)) / 20000 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map(({ p }) => p);
}

export default async function BasketPage() {
  const [items, settings] = await Promise.all([suggestions(), getPublicSettings()]);
  return <CartPage promises={settings.product_page.points.slice(0, 2).map((p) => fillStoreTokens(p.text, settings))} suggestions={items.length ? <ProductRail heading="Did you forget anything?" items={items} /> : null} />;
}
