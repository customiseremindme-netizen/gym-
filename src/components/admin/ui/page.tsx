import { ArrowLeft, CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const WIDTHS = { full: "max-w-none", wide: "max-w-[62rem]", narrow: "max-w-[44rem]" } as const;

/** Title row and body of one admin page. */
export function Page({
  title,
  back,
  badges,
  subtitle,
  actions,
  width = "wide",
  children,
}: {
  title: ReactNode;
  back?: { href: string; label: string };
  badges?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  width?: keyof typeof WIDTHS;
  children: ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full px-3 pb-24 pt-4 sm:px-5 lg:pb-12", WIDTHS[width])}>
      <header className="mb-4 flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-1.5">
          {back ? (
            <Link href={back.href} aria-label={`Back to ${back.label}`} title={`Back to ${back.label}`} className="-ml-1.5 grid size-9 shrink-0 place-items-center rounded-lg hover:bg-black/5 md:size-7">
              <ArrowLeft aria-hidden className="size-4.5" />
            </Link>
          ) : null}
          <div className="min-w-0 pt-1 md:pt-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="min-w-0 break-words text-lg/7 font-bold md:text-xl/6">{title}</h1>
              {badges}
            </div>
            {subtitle ? <p className="mt-0.5 text-ad-sub">{subtitle}</p> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}

/** Main column with a narrower one beside it (below it on small screens, or above with `asideFirst`). */
export function Columns({ children, aside, asideFirst }: { children: ReactNode; aside: ReactNode; asideFirst?: boolean }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
      <div className="grid min-w-0 gap-4">{children}</div>
      <div className={cn("grid min-w-0 gap-4", asideFirst && "max-lg:order-first")}>{aside}</div>
    </div>
  );
}

/** A row of figures above a list, like "Orders today: 4". */
export function Figures({ title, items }: { title?: string; items: { label: string; value: ReactNode; hint?: string }[] }) {
  return (
    <section aria-label={title} className="no-bar flex min-w-0 overflow-x-auto rounded-xl bg-white shadow-ad-card">
      {title ? <h2 className="flex shrink-0 items-center border-r border-ad-line px-4 font-semibold">{title}</h2> : null}
      <dl className="flex min-w-max flex-1">
        {items.map((i) => (
          <div key={i.label} className="min-w-28 flex-1 border-r border-ad-line px-4 py-2.5 last:border-0" title={i.hint}>
            <dt className="whitespace-nowrap text-xs text-ad-sub">{i.label}</dt>
            <dd className="text-sm font-semibold">{i.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Stack({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid gap-4 [&>*]:min-w-0", className)}>{children}</div>;
}

export function Card({
  title,
  hint,
  actions,
  children,
  flush,
  className,
  id,
}: {
  title?: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  /** No padding around the content (for tables and lists). */
  flush?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("min-w-0 rounded-xl bg-white shadow-ad-card", id && "scroll-mt-20", className)}>
      {title || actions ? (
        <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3.5", flush && "pb-3", !children && "pb-4")}>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm/5 font-semibold">{title}</h2>
            {hint ? <p className="mt-0.5 text-ad-sub">{hint}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children ? <div className={cn(!flush && "p-4", !flush && title && "pt-3")}>{children}</div> : null}
    </section>
  );
}

/** A band across a card, separated by a line. */
export function CardBand({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("-mx-4 border-t border-ad-line px-4 py-3.5 last:-mb-4", className)}>{children}</div>;
}

const BANNERS: Record<"info" | "good" | "warn" | "bad", { icon: LucideIcon; head: string }> = {
  info: { icon: Info, head: "bg-ad-info text-ad-info-ink" },
  good: { icon: CircleCheck, head: "bg-ad-good text-ad-good-ink" },
  warn: { icon: TriangleAlert, head: "bg-ad-wait text-ad-wait-ink" },
  bad: { icon: CircleAlert, head: "bg-ad-bad text-ad-bad-ink" },
};

/** An important note about the page or a card. */
export function Banner({ tone = "info", title, children, action, className }: { tone?: keyof typeof BANNERS; title?: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  const { icon: Icon, head } = BANNERS[tone];
  if (!title) {
    return (
      <div className={cn("flex items-start gap-2 rounded-lg px-3 py-2.5", head, className)}>
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1">
          {children}
          {action ? <div className="mt-2">{action}</div> : null}
        </div>
      </div>
    );
  }
  return (
    <div className={cn("overflow-hidden rounded-xl bg-white shadow-ad-card", className)}>
      <p className={cn("flex items-start gap-2 px-3.5 py-2.5 font-semibold", head)}>
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>{title}</span>
      </p>
      {children || action ? (
        <div className="px-3.5 py-3">
          {children}
          {action ? <div className="mt-2.5 flex flex-wrap gap-2">{action}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon?: LucideIcon; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center">
      {Icon ? (
        <span className="mb-4 grid size-14 place-items-center rounded-2xl bg-ad-fill text-ad-sub">
          <Icon aria-hidden className="size-6" strokeWidth={1.6} />
        </span>
      ) : null}
      <h2 className="text-base font-semibold">{title}</h2>
      {children ? <div className="mt-1 text-ad-sub">{children}</div> : null}
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

/** Label and value pairs. */
export function Facts({ items, className }: { items: { label: ReactNode; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-4 gap-y-2 sm:grid-cols-[10rem_minmax(0,1fr)]", className)}>
      {items.map((item, i) => (
        <div key={i} className="contents">
          <dt className="text-ad-sub">{item.label}</dt>
          <dd className="min-w-0 break-words max-sm:-mt-1.5">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
