import { photoUrl } from "@/lib/photos/address";
import { cn } from "@/lib/utils";

const SIZES = { sm: "size-8 rounded-md", md: "size-10 rounded-lg", lg: "size-16 rounded-lg" } as const;

/** A small square product picture for lists; the first letters of the name when there is none. */
export function Thumb({ url, name, size = "md", className }: { url: string | null | undefined; name: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden border border-ad-line bg-white text-xs font-semibold text-ad-sub", SIZES[size], className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- our own photo route already makes the right size
        <img src={photoUrl(url, size === "sm" ? 96 : 256)} alt="" loading="lazy" decoding="async" className="size-full object-contain" />
      ) : (
        <span aria-hidden>
          {name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")
            .toUpperCase()}
        </span>
      )}
    </span>
  );
}
