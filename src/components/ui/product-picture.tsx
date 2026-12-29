import type { CatalogImage } from "@/lib/data/catalog";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

/**
 * A product's picture on its coloured ground. Cut-out pictures stand on the
 * ground, photos fill it, and a product without a picture shows its name (its
 * first letters where the picture is small).
 */
export function ProductPicture({ image, title, sizes, priority, className, pad = "p-[7%]" }: { image: CatalogImage | null; title: string; sizes: string; priority?: boolean; className?: string; pad?: string }) {
  if (!image) {
    if (sizes === PHOTO_SHOWN.thumb) {
      const letters = title.split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase());
      return (
        <span aria-hidden className={cn("display-md grid size-full place-items-center text-lg text-(--deep)", className)}>
          {letters.join("")}
        </span>
      );
    }
    return (
      <span aria-hidden className={cn("display-md grid size-full place-items-center p-4 text-center text-(--deep)", className)}>
        <span className="line-clamp-3 text-[clamp(0.9rem,1.6vw,1.35rem)]">{title}</span>
      </span>
    );
  }
  return (
    <Photo
      src={image.url}
      alt={image.alt}
      sizes={sizes}
      priority={priority}
      className={cn("size-full", image.kind === "cutout" ? cn("object-contain", pad) : "object-cover", className)}
    />
  );
}
