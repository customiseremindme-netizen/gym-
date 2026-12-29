import type { ComponentProps } from "react";
import { photoSrcSet, photoUrl } from "@/lib/photos/address";
import { cn } from "@/lib/utils";

/**
 * A photo in the sizes this shop keeps ready (see lib/photos). `sizes` says how
 * wide it is on screen, so phones load a small copy.
 */
export function Photo({ src, sizes, alt, priority, className, ...props }: Omit<ComponentProps<"img">, "src" | "srcSet"> & { src: string; sizes: string; alt: string; priority?: boolean }) {
  const srcSet = photoSrcSet(src, sizes);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- sizes are made once and stored, see lib/photos/store.ts
    <img
      src={srcSet ? photoUrl(src, 640) : src}
      srcSet={srcSet ?? undefined}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={cn("block", className)}
      {...props}
    />
  );
}
