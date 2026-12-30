import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CategoryEditor } from "@/components/admin/products/category-editor";
import { categoryChoices } from "@/lib/admin/products";
import { loadCategoryDraft, loadCategoryTree } from "@/lib/admin/shelves";
import { requireStaffPage } from "@/lib/auth/session";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireStaffPage("products.write");
  const category = await loadCategoryDraft((await params).id);
  return { title: category?.draft.name ?? "Category" };
}

export default async function CategoryPage({ params }: Props) {
  await requireStaffPage("products.write");
  const category = await loadCategoryDraft((await params).id);
  if (!category) notFound();
  const [all, tree, settings, url] = await Promise.all([categoryChoices(), loadCategoryTree(), getAllSettings(), getRequestSiteUrl()]);
  const mains = tree.map((c) => ({ id: c.id, name: c.name, parentId: null, parent: null, active: c.active, tone: c.tone, pattern: c.pattern }));
  return <CategoryEditor key={category.id} category={{ id: category.id, products: category.products, children: category.children }} start={category.draft} mains={mains} all={all} site={{ name: settings.store.name, url }} />;
}
