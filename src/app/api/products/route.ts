import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/data/catalog";
import { toCard } from "@/components/product/card-item";

export const dynamic = "force-dynamic";

/** Cards for "seen recently": /api/products?slugs=a,b,c */
export async function GET(request: Request) {
  const slugs = (new URL(request.url).searchParams.get("slugs") ?? "").split(",").filter((s) => /^[a-z0-9-]{1,160}$/.test(s)).slice(0, 12);
  if (!slugs.length) return NextResponse.json({ items: [] });
  const bySlug = new Map((await getCatalog()).map((p) => [p.slug, p]));
  const items = slugs.map((s) => bySlug.get(s)).filter((p) => !!p).map(toCard);
  return NextResponse.json({ items }, { headers: { "cache-control": "public, max-age=60" } });
}
