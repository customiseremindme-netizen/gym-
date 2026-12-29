import { NextResponse } from "next/server";
import { bestVariant, getCatalog, getCategories, getCollections } from "@/lib/data/catalog";
import { listCmsPages } from "@/lib/data/content";
import { matchesSearch, searchItems } from "@/lib/search";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";

export const dynamic = "force-dynamic";

/** Suggestions while the visitor types in the search box. */
export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (query.length < 2) return NextResponse.json({ products: [], links: [], total: 0 });
  if (!(await checkRateLimit("search", await getClientIp()))) return NextResponse.json({ products: [], links: [], total: 0 }, { status: 429 });
  const [catalog, categories, collections, recipes] = await Promise.all([getCatalog(), getCategories(), getCollections(), listCmsPages("recipe")]);
  const found = searchItems(catalog, query);
  const links = [
    ...categories.filter((c) => matchesSearch(query, [c.name, c.localName])).slice(0, 3).map((c) => ({ label: c.name, kind: "Category", href: `/categories/${c.slug}`, tone: c.tone })),
    ...collections.filter((c) => matchesSearch(query, [c.title])).slice(0, 2).map((c) => ({ label: c.title, kind: "Collection", href: `/collections/${c.slug}`, tone: c.tone })),
    ...recipes.filter((r) => matchesSearch(query, [r.title, ...r.tags])).slice(0, 2).map((r) => ({ label: r.title, kind: "Recipe", href: `/recipes/${r.slug}`, tone: "dal" })),
  ];
  return NextResponse.json(
    {
      total: found.length,
      links,
      products: found.slice(0, 6).map((p) => {
        const v = bestVariant(p);
        return { slug: p.slug, title: p.title, pack: v.title, pricePaise: v.pricePaise, soldOut: v.available <= 0, image: p.image, tone: p.tone };
      }),
    },
    { headers: { "cache-control": "public, max-age=30" } },
  );
}
