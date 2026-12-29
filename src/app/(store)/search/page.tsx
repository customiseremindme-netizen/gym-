import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { getServiceDb } from "@/lib/db/client";
import { getCatalog, getCategories, getCategoryTree } from "@/lib/data/catalog";
import { listCmsPages } from "@/lib/data/content";
import { matchesSearch, searchItems } from "@/lib/search";
import { Listing, type SearchParams } from "@/components/shop/listing";
import { RecipeCard } from "@/components/content/recipe-card";
import { Empty } from "@/components/ui/empty";
import { LinkButton } from "@/components/ui/button";
import { Pattern, toneVars } from "@/components/ui/plot";
import { SectionHeading } from "@/components/ui/section-heading";

export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true } };

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (raw ?? "").trim().slice(0, 80);
  const [catalog, categories, tree, recipes] = await Promise.all([getCatalog(), getCategories(), getCategoryTree(), listCmsPages("recipe")]);
  const items = query ? searchItems(catalog, query) : [];
  const places = query ? categories.filter((c) => matchesSearch(query, [c.name, c.localName])).slice(0, 6) : [];
  const dishes = query ? recipes.filter((r) => matchesSearch(query, [r.title, r.excerpt, ...r.tags])).slice(0, 4) : [];

  // What people look for, and what they don't find, is shown in the admin (Analytics).
  if (query && !Object.keys(params).some((k) => k !== "q")) {
    after(async () => {
      await getServiceDb()?.rpc("log_search", { p_term: query.toLowerCase(), p_results: items.length });
    });
  }

  return (
    <>
      <div className="wrap-site pt-8 lg:pt-12">
        <h1 className="display text-[2.5rem] sm:text-[3.2rem]">{query ? <>“{query}”</> : "Search"}</h1>
        {places.length ? (
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Matching departments">
            {places.map((c) => (
              <li key={c.id}>
                <Link href={`/categories/${c.slug}`} style={toneVars(c.tone)} className="control narrow flex h-11 items-center bg-(--tint) px-4 text-[1.05rem] font-semibold text-(--deep) hover:bg-(--bg) hover:text-(--on)">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <Listing
        items={items}
        params={params}
        path="/search"
        keep={{ q: query }}
        scope={{ parentId: null, title: "Department" }}
        ownOrder="Best match"
        empty={
          <>
            <Empty
              title={query ? "We don't have that yet" : "What are you looking for?"}
              text={query ? "Check the spelling, try a shorter word, or use the name you'd say at home, like haldi or ragi. You can also ask us to stock it." : "Type a product in the search box above, or pick a department."}
            >
              {query ? (
                <LinkButton href="/contact" variant="outline">
                  Ask us to stock it
                </LinkButton>
              ) : null}
              <LinkButton href="/shop">See all products</LinkButton>
            </Empty>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {tree
                .filter((c) => c.showInMenu)
                .map((c) => (
                  <li key={c.id}>
                    <Link href={`/categories/${c.slug}`} style={toneVars(c.tone)} className="box relative isolate flex h-20 items-end overflow-hidden bg-(--bg) text-(--on)">
                      <Pattern tone={c.tone} name={c.pattern} className="-z-10" />
                      <span className="display-md bg-(--bg) px-3 pb-2 pt-1.5 text-xl">{c.name}</span>
                    </Link>
                  </li>
                ))}
            </ul>
          </>
        }
      />
      {dishes.length ? (
        <section className="wrap-site mt-16">
          <div className="mb-5">
            <SectionHeading>Recipes</SectionHeading>
          </div>
          <ul className="grid gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {dishes.map((r) => (
              <li key={r.id}>
                <RecipeCard page={r} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
