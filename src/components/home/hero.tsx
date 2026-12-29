import Link from "next/link";
import type { CategoryNode } from "@/lib/data/catalog";
import type { SectionContent } from "@/lib/cms/sections";
import { cn } from "@/lib/utils";
import { LinkButton } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { Pattern, toneVars } from "@/components/ui/plot";

/*
 * The shop as farmland from above: one field per department, each in its crop's
 * colour and planted in its own way. Seven big fields surround the headline on a
 * wide screen, the others follow as narrow strips along the bottom edge.
 */
const FIELDS = [
  "lg:col-start-6 lg:col-span-3 lg:row-start-1 lg:row-span-4 col-span-3 row-span-3",
  "lg:col-start-9 lg:col-span-2 lg:row-start-1 lg:row-span-2 col-span-3 row-span-2",
  "lg:col-start-11 lg:col-span-2 lg:row-start-1 lg:row-span-2 col-span-3 row-span-3",
  "lg:col-start-9 lg:col-span-4 lg:row-start-3 lg:row-span-2 col-span-3 row-span-3",
  "lg:col-start-6 lg:col-span-2 lg:row-start-5 lg:row-span-2 col-span-3 row-span-3",
  "lg:col-start-8 lg:col-span-3 lg:row-start-5 lg:row-span-2 col-span-3 row-span-2",
  "lg:col-start-11 lg:col-span-2 lg:row-start-5 lg:row-span-2 col-span-6 row-span-1",
];
/** Fields wider than they are tall: the picture stands at the side, not underneath. */
const WIDE = new Set([3, 5, 6]);

function Field({ category, index, wide, strip, className }: { category: CategoryNode; index: number; wide?: boolean; strip?: boolean; className: string }) {
  return (
    <Link
      href={`/categories/${category.slug}`}
      className={cn("plot group/plot box relative isolate flex overflow-hidden bg-(--bg) text-(--on) focus-visible:z-10", className)}
      style={{ ...toneVars(category.tone), ["--i" as string]: index + 1 }}
    >
      <Pattern tone={category.tone} name={category.pattern} className="-z-10" />
      <span className={cn("display relative z-10 self-start bg-(--bg) px-3 pb-2 pt-2.5 !leading-[0.95]", strip ? "max-w-[62%] text-[1.15rem] sm:text-xl" : wide ? "max-w-[58%] text-[1.3rem] sm:text-2xl xl:text-[1.75rem]" : "max-w-[92%] text-[1.3rem] sm:text-2xl xl:text-[1.75rem]")}>{category.name}</span>
      {category.imageUrl ? (
        <Photo
          src={category.imageUrl}
          alt=""
          sizes="(min-width: 1024px) 24vw, 45vw"
          priority={index < 2}
          className={cn(
            "absolute bottom-0 right-0 object-contain object-bottom transition-transform duration-500 ease-out group-hover/plot:-translate-y-1.5 group-hover/plot:scale-[1.03]",
            strip ? "h-[92%] w-[44%] object-right-bottom p-1.5" : wide ? "h-[90%] w-[60%] object-right-bottom p-2" : "h-[66%] w-full p-1.5",
          )}
        />
      ) : null}
    </Link>
  );
}

export function FieldHero({ content, categories }: { content: SectionContent<"field_hero">; categories: CategoryNode[] }) {
  const picked = content.category_ids.length ? content.category_ids.map((id) => categories.find((c) => c.id === id)).filter((c): c is CategoryNode => !!c) : categories.filter((c) => c.showInMenu);
  const main = picked.slice(0, 7);
  const strip = content.category_ids.length ? picked.slice(7) : picked.slice(7, 13);
  const few = main.length < 7;
  return (
    <section aria-label="Welcome" className="mx-auto max-w-[120rem] p-1.5 sm:p-2">
      <div className="grid auto-rows-[3.9rem] grid-cols-6 gap-1.5 sm:auto-rows-[4.6rem] sm:gap-2 lg:auto-rows-[minmax(4.6rem,5.9rem)] lg:grid-cols-12">
        <div className={cn("plot box col-span-6 row-span-5 flex flex-col justify-center bg-ink px-5 py-8 text-on-ink sm:px-9 lg:col-span-5 lg:row-start-1 lg:px-12", few ? "lg:row-span-4" : "lg:row-span-6")}>
          <h1 className="display text-[clamp(2.7rem,5.6vw,5.4rem)] leading-[0.92] text-on-ink">{content.headline}</h1>
          {content.text ? <p className="mt-5 max-w-[34rem] text-[1.05rem] leading-relaxed opacity-90 lg:text-lg">{content.text}</p> : null}
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            {content.primary_cta.label && content.primary_cta.href ? (
              <LinkButton size="lg" href={content.primary_cta.href}>
                {content.primary_cta.label}
              </LinkButton>
            ) : null}
            {content.secondary_cta.label && content.secondary_cta.href ? (
              <Link href={content.secondary_cta.href} className="inline-flex min-h-11 items-center font-semibold underline decoration-accent decoration-2 underline-offset-[6px] hover:decoration-on-ink">
                {content.secondary_cta.label}
              </Link>
            ) : null}
          </div>
        </div>
        {main.map((c, i) => (
          <Field key={c.id} category={c} index={i} wide={!few && WIDE.has(i)} className={few ? "col-span-3 row-span-2 lg:col-span-3" : FIELDS[i]!} />
        ))}
      </div>
      {strip.length ? (
        <ul className="mt-1.5 grid grid-cols-2 gap-1.5 sm:mt-2 sm:grid-cols-3 sm:gap-2 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
          {strip.map((c, i) => (
            <li key={c.id}>
              <Field category={c} index={i + 7} strip className="h-22 sm:h-26" />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
