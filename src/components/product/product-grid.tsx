import type { CatalogItem } from "@/lib/data/catalog";
import { cn } from "@/lib/utils";
import { toCard } from "./card-item";
import { ProductCard } from "./product-card";

export function ProductGrid({ items, showUnitPrice, priority = 0, className, headingLevel }: { items: CatalogItem[]; showUnitPrice?: boolean; /** How many pictures to load first. */ priority?: number; className?: string; headingLevel?: "h2" | "h3" }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5", className)}>
      {items.map((p, i) => (
        <li key={p.id}>
          <ProductCard item={toCard(p)} showUnitPrice={showUnitPrice} priority={i < priority} headingLevel={headingLevel} />
        </li>
      ))}
    </ul>
  );
}
