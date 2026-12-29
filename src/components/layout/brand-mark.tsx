import type { PublicSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

/** The logo from Settings → Brand, or the store's name set as a wordmark until there is one. */
export function BrandMark({ settings, onDark, className }: { settings: Pick<PublicSettings, "store" | "brand">; onDark?: boolean; className?: string }) {
  const { brand, store } = settings;
  if (brand.logo_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- the owner's logo, any format including SVG
      <img
        src={brand.logo_url}
        width={brand.logo_width}
        height={brand.logo_height}
        alt={brand.logo_alt || store.name}
        className={cn("h-9 w-auto max-w-44 object-contain object-left lg:h-11 lg:max-w-56", onDark && "box bg-white p-1.5", className)}
      />
    );
  }
  return (
    <span className={cn("display flex items-center gap-2 text-[1.55rem] lg:text-[1.85rem]", onDark ? "text-on-ink" : "text-ink", className)}>
      <svg aria-hidden viewBox="0 0 28 28" className="size-6 shrink-0 lg:size-7">
        <rect width="13" height="13" fill="var(--color-accent)" />
        <rect x="15" width="13" height="8" fill="#8ABB42" />
        <rect x="15" y="10" width="13" height="18" fill="var(--color-leaf)" stroke={onDark ? "currentColor" : "none"} strokeWidth={onDark ? 0.6 : 0} />
        <rect y="15" width="13" height="13" fill="#CF3A28" />
      </svg>
      <span className="-my-[0.15em] truncate py-[0.15em]">{store.name}</span>
    </span>
  );
}
