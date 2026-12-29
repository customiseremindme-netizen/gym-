import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { breadcrumbJsonLd, JsonLd } from "@/lib/seo/jsonld";

export function Breadcrumbs({ items, site, className }: { items: { name: string; href: string }[]; /** Set to add the structured data search engines read. */ site?: string; className?: string }) {
  const all = [{ name: "Home", href: "/" }, ...items];
  return (
    <nav aria-label="You are here" className={className}>
      {site ? <JsonLd data={breadcrumbJsonLd(site, all)} /> : null}
      <ol className="no-bar flex items-center gap-1 overflow-x-auto whitespace-nowrap text-sm text-muted">
        {all.map((item, i) => (
          <li key={item.href} className="flex items-center gap-1">
            {i ? <ChevronRight aria-hidden className="size-3.5 shrink-0" /> : null}
            {i === all.length - 1 ? (
              <span aria-current="page" className="text-body">
                {item.name}
              </span>
            ) : (
              <Link href={item.href} className="py-1 hover:text-ink hover:underline">
                {item.name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
