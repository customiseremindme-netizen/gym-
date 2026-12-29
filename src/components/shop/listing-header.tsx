import Link from "next/link";
import type { ReactNode } from "react";
import type { ToneName } from "@/lib/design/tones";
import { cn } from "@/lib/utils";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Photo } from "@/components/ui/photo";
import { Pattern, toneVars } from "@/components/ui/plot";

/** The top of a product list: its own field, with the name on a clear patch. */
export function ListingHeader({
  title,
  localName,
  text,
  tone,
  pattern,
  imageUrl,
  crumbs,
  site,
  links = [],
}: {
  title: string;
  localName?: string | null;
  text?: ReactNode;
  tone: ToneName;
  pattern: string;
  imageUrl?: string | null;
  crumbs: { name: string; href: string }[];
  site?: string;
  /** The shelves inside this department. */
  links?: { label: string; href: string; current?: boolean }[];
}) {
  return (
    <>
      <div className="wrap-site py-3">
        <Breadcrumbs items={crumbs} site={site} />
      </div>
      <div className="mx-auto max-w-[120rem] px-1.5 sm:px-2">
        <header className="box relative isolate flex overflow-hidden bg-(--bg) text-(--on)" style={toneVars(tone)}>
          <Pattern tone={tone} name={pattern} className="-z-10" />
          <div className="relative z-10 min-w-0 max-w-3xl flex-1 bg-(--bg) px-4 py-7 sm:px-6 lg:min-w-[34rem] lg:flex-none lg:py-10 lg:pl-[max(2rem,calc((100vw-86rem)/2+1.5rem))] lg:pr-12">
            <h1 className="display text-[2.7rem] text-(--on) sm:text-[3.4rem] lg:text-[4rem]">{title}</h1>
            {localName ? <p className="mt-1 text-xl font-medium opacity-95">{localName}</p> : null}
            {text ? <div className="mt-3 max-w-xl text-[1.05rem] opacity-95">{text}</div> : null}
          </div>
          {imageUrl ? <Photo src={imageUrl} alt="" sizes="(min-width: 1024px) 26vw, 34vw" priority className="absolute bottom-0 right-3 hidden h-[94%] w-auto max-w-[30%] object-contain object-bottom md:block lg:right-[8%]" /> : null}
        </header>
      </div>
      {links.length ? (
        <nav aria-label={`Inside ${title}`} className="wrap-site mt-4">
          <ul className="no-bar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 xl:mx-0 xl:flex-wrap xl:px-0">
            {links.map((l) => (
              <li key={l.href} className="shrink-0">
                <Link
                  href={l.href}
                  aria-current={l.current ? "page" : undefined}
                  style={toneVars(tone)}
                  className={cn("control narrow flex h-11 items-center whitespace-nowrap px-4 text-[1.05rem] font-semibold", l.current ? "bg-(--bg) text-(--on)" : "bg-(--tint) text-(--deep) hover:bg-(--bg) hover:text-(--on)")}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </>
  );
}
