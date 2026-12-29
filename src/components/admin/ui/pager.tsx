import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { hrefWith, type SearchParams } from "@/lib/admin/params";
import { adButton } from "./button";

/** "1 to 50 of 230" with previous and next. */
export function Pager({ path, params, page, size, total }: { path: string; params: SearchParams; page: number; size: number; total: number }) {
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / size));
  const from = (page - 1) * size + 1;
  const step = (to: number, label: string, Icon: typeof ChevronLeft) =>
    to >= 1 && to <= pages ? (
      <Link href={hrefWith(path, params, { page: to === 1 ? null : String(to) })} className={adButton({ size: "icon" })} aria-label={label} title={label}>
        <Icon aria-hidden />
      </Link>
    ) : (
      <span className={adButton({ size: "icon", className: "bg-[#f0f0f0] text-[#b5b5b5] shadow-none" })} aria-hidden>
        <Icon />
      </span>
    );
  return (
    <nav aria-label="Pages of this list" className="flex items-center gap-2 border-t border-ad-line px-3 py-2 md:px-4">
      {pages > 1 ? (
        <span className="flex gap-1">
          {step(page - 1, "Previous page", ChevronLeft)}
          {step(page + 1, "Next page", ChevronRight)}
        </span>
      ) : null}
      <p className="tabular-nums text-ad-sub">
        {pages > 1 ? `${from} to ${Math.min(total, page * size)} of ${total.toLocaleString("en-IN")}` : `${total.toLocaleString("en-IN")} in total`}
      </p>
    </nav>
  );
}
