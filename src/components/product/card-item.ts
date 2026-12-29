import type { CatalogItem } from "@/lib/data/catalog";

/** What a card needs to know about a product (a light part of the catalogue). */
export type CardItem = Pick<CatalogItem, "id" | "slug" | "title" | "blurb" | "tone" | "pattern" | "image" | "variants" | "perishable" | "rating" | "createdAt">;

/** Trims a catalogue entry to what the card shows, so pages send less to the phone. */
export function toCard(p: CatalogItem): CardItem {
  const { id, slug, title, blurb, tone, pattern, image, variants, perishable, rating, createdAt } = p;
  return { id, slug, title, blurb, tone, pattern, image, variants, perishable, rating, createdAt };
}
