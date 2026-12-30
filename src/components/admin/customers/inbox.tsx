import { ArrowLeft, Inbox as InboxIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { whenText } from "@/lib/admin/format";
import { hrefWith, type SearchParams } from "@/lib/admin/params";
import { cn } from "@/lib/utils";
import { EmptyState } from "../ui/page";

export type InboxRow = { id: string; title: string; text: string; at: string; isNew?: boolean; badge?: ReactNode };

/**
 * A list on the left and the open entry on the right. On phones the list comes
 * first, and an open entry takes its place with a way back.
 */
export function Inbox({
  path,
  params,
  rows,
  openId,
  filters,
  pager,
  nothing,
  back,
  hint,
  children,
}: {
  path: string;
  params: SearchParams;
  rows: InboxRow[];
  openId: string | null;
  filters: ReactNode;
  pager: ReactNode;
  /** Shown when the list is empty. */
  nothing: string;
  /** "All messages" */
  back: string;
  /** Shown on the right while nothing is open. */
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <section className={cn("min-w-0 rounded-xl bg-white shadow-ad-card", openId && "max-lg:hidden")}>
        {filters}
        {rows.length === 0 ? (
          <p className="border-t border-ad-line px-4 py-8 text-center text-ad-sub">{nothing}</p>
        ) : (
          <ul className="border-t border-ad-line">
            {rows.map((r) => (
              <li key={r.id} className="border-b border-ad-line last:border-0">
                <Link
                  href={hrefWith(path, params, { id: r.id })}
                  scroll={false}
                  aria-current={r.id === openId ? "true" : undefined}
                  className={cn("block px-4 py-2.5 hover:bg-ad-hover", r.id === openId && "bg-ad-fill shadow-[inset_3px_0_0_#1a1a1a]")}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={cn("flex min-w-0 items-center gap-1.5", r.isNew ? "font-bold" : "font-medium")}>
                      {r.isNew ? <span aria-label="New:" role="img" className="size-2 shrink-0 rounded-full bg-ad-link" /> : null}
                      <span className="truncate">{r.title}</span>
                    </span>
                    <span className="shrink-0 text-xs text-ad-sub">{whenText(r.at)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-ad-sub">{r.text}</span>
                    {r.badge}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {pager}
      </section>
      <div className={cn("min-w-0", !openId && "max-lg:hidden")}>
        {openId ? (
          <>
            <Link href={hrefWith(path, params, { id: null })} className="mb-3 inline-flex min-h-9 items-center gap-1.5 font-semibold text-ad-link lg:hidden">
              <ArrowLeft aria-hidden className="size-4" />
              {back}
            </Link>
            {children}
          </>
        ) : (
          <div className="rounded-xl bg-white shadow-ad-card">
            <EmptyState icon={InboxIcon} title={hint} />
          </div>
        )}
      </div>
    </div>
  );
}
