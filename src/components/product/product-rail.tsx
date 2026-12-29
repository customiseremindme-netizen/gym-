import type { CatalogItem } from "@/lib/data/catalog";
import { Rail } from "@/components/ui/rail";
import { MoreLink, SectionHeading } from "@/components/ui/section-heading";
import { toCard } from "./card-item";
import { ProductCard } from "./product-card";

export function ProductRail({ heading, text, items, cta, showUnitPrice }: { heading: string; text?: string; items: CatalogItem[]; cta?: { label: string; href: string }; showUnitPrice?: boolean }) {
  if (items.length === 0) return null;
  return (
    <Rail label={heading} heading={<SectionHeading text={text}>{heading}</SectionHeading>} aside={cta?.label && cta.href ? <MoreLink href={cta.href}>{cta.label}</MoreLink> : null}>
      {items.map((p) => (
        <li key={p.id} className="w-[43vw] max-w-56 shrink-0 snap-start sm:w-52 lg:w-60 lg:max-w-none">
          <ProductCard item={toCard(p)} showUnitPrice={showUnitPrice} />
        </li>
      ))}
    </Rail>
  );
}
