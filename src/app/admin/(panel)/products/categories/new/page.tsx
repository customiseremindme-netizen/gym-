import type { Metadata } from "next";
import { CategoryEditor } from "@/components/admin/products/category-editor";
import { param, type SearchParams } from "@/lib/admin/params";
import { categoryChoices } from "@/lib/admin/products";
import { loadCategoryTree } from "@/lib/admin/shelves";
import { requireStaffPage } from "@/lib/auth/session";
import { blankCategory } from "@/lib/products/shelves";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = { title: "Add category" };

export default async function NewCategoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("products.write");
  const wanted = param(await searchParams, "parent", 36);
  const [all, tree, settings, url] = await Promise.all([categoryChoices(), loadCategoryTree(), getAllSettings(), getRequestSiteUrl()]);
  const mains = tree.map((c) => ({ id: c.id, name: c.name, parentId: null, parent: null, active: c.active, tone: c.tone, pattern: c.pattern }));
  return <CategoryEditor key={wanted} category={null} start={blankCategory(mains.some((m) => m.id === wanted) ? wanted : "")} mains={mains} all={all} site={{ name: settings.store.name, url }} />;
}
