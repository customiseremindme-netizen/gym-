import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth/session";
import { getCatalogItems } from "@/lib/data/catalog";
import { getPublicSettings } from "@/lib/settings";
import { getWishlistIds } from "@/lib/wishlist";
import { toCard } from "@/components/product/card-item";
import { SavedProducts } from "@/components/product/saved-products";

export const metadata: Metadata = { title: "Saved for later", robots: { index: false } };

export default async function WishlistPage() {
  const [ids, user, settings] = await Promise.all([getWishlistIds(), getSessionUser(), getPublicSettings()]);
  const items = await getCatalogItems(ids);
  return <SavedProducts items={items.map(toCard)} signedIn={!!user} showUnitPrice={settings.product_page.show_unit_price} />;
}
