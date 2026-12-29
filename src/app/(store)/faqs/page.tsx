import type { Metadata } from "next";
import Link from "next/link";
import { fillStoreTokens } from "@/lib/cms/tokens";
import { getFaqs } from "@/lib/data/content";
import { faqJsonLd, JsonLd } from "@/lib/seo/jsonld";
import { getPublicSettings } from "@/lib/settings";
import { plainText } from "@/lib/utils";
import { slugify } from "@/lib/validation/common";
import { FaqList } from "@/components/content/faq-list";
import { PageTitle } from "@/components/content/page-title";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Questions and answers", description: "Delivery, payment, returns and what organic means: short answers to what people ask us.", alternates: { canonical: "/faqs" } };

export default async function FaqsPage() {
  const [faqs, settings] = await Promise.all([getFaqs(), getPublicSettings()]);
  const items = faqs.map((f) => ({ id: f.id, category: f.category || "Other", question: fillStoreTokens(f.question, settings), answer: fillStoreTokens(f.answer_md, settings) }));
  const groups = [...new Set(items.map((f) => f.category))];
  return (
    <>
      {items.length ? <JsonLd data={faqJsonLd(items.map((f) => ({ question: f.question, answer: plainText(f.answer) })))} /> : null}
      <PageTitle title="Questions and answers" />
      <div className="wrap-site mt-8 grid gap-x-16 gap-y-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Topics" className="hidden lg:sticky lg:top-40 lg:block lg:self-start">
          <ul className="border-t border-line">
            {groups.map((g) => (
              <li key={g} className="border-b border-line">
                <a href={`#${slugify(g)}`} className="narrow flex h-12 items-center text-lg font-semibold text-muted hover:text-ink">
                  {g}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="max-w-3xl space-y-12">
          {groups.map((g) => (
            <section key={g} id={slugify(g)} className="scroll-mt-40">
              <h2 className="display-md mb-3 text-[1.8rem]">{g}</h2>
              <FaqList items={items.filter((f) => f.category === g)} />
            </section>
          ))}
          <section className="box bg-wash p-6 sm:p-8">
            <h2 className="display-md text-2xl">Didn&apos;t find it?</h2>
            <p className="mt-1.5">
              Write to us, or{" "}
              <Link href="/track-order" className="font-semibold text-leaf underline underline-offset-4">
                look up your order
              </Link>
              .
            </p>
            <LinkButton href="/contact" className="mt-5">
              Contact us
            </LinkButton>
          </section>
        </div>
      </div>
    </>
  );
}
