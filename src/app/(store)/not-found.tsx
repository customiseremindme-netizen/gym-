import type { Metadata } from "next";
import Link from "next/link";
import { getCategoryTree } from "@/lib/data/catalog";
import { LinkButton } from "@/components/ui/button";
import { Plot } from "@/components/ui/plot";

export const metadata: Metadata = { title: "Not here" };

export default async function NotFound() {
  const categories = await getCategoryTree();
  return (
    <div className="wrap-site pt-10 lg:pt-16">
      <h1 className="display max-w-3xl text-[3rem] sm:text-7xl">Nothing grows here</h1>
      <p className="mt-4 max-w-xl text-lg">This page has moved or never was. Try the search at the top, or one of these.</p>
      <ul className="mt-9 grid grid-cols-2 gap-2 md:grid-cols-4">
        {categories.slice(0, 8).map((c) => (
          <li key={c.id}>
            <Link href={`/categories/${c.slug}`} className="group/f block">
              <Plot tone={c.tone} pattern={c.pattern} className="flex h-32 items-end p-4 sm:h-40">
                <span className="display-md text-2xl group-hover/f:underline">{c.name}</span>
              </Plot>
            </Link>
          </li>
        ))}
      </ul>
      <LinkButton href="/" size="lg" className="mt-8">
        Go to the front page
      </LinkButton>
    </div>
  );
}
