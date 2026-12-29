import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Page numbers under a long list. */
export function Pages({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  const shown = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const box = "control grid h-11 min-w-11 place-items-center border px-3 font-semibold tabular-nums";
  return (
    <nav aria-label="Pages" className="mt-12 flex flex-wrap items-center justify-center gap-2">
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev" aria-label="Previous page" className={cn(box, "border-line-strong text-ink hover:border-ink")}>
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
      ) : null}
      {shown.map((n, i) => (
        <span key={n} className="flex items-center gap-2">
          {i > 0 && n - shown[i - 1]! > 1 ? <span aria-hidden>…</span> : null}
          <Link href={href(n)} aria-label={`Page ${n}`} aria-current={n === page ? "page" : undefined} className={cn(box, n === page ? "border-ink bg-ink text-on-ink" : "border-line-strong text-ink hover:border-ink")}>
            {n}
          </Link>
        </span>
      ))}
      {page < pages ? (
        <Link href={href(page + 1)} rel="next" aria-label="Next page" className={cn(box, "border-line-strong text-ink hover:border-ink")}>
          <ArrowRight aria-hidden className="size-5" />
        </Link>
      ) : null}
    </nav>
  );
}
