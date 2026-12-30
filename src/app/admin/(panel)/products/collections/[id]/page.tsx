import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollectionEditor } from "@/components/admin/products/collection-editor";
import { pick } from "@/lib/admin/pick";
import { productChoices } from "@/lib/admin/products";
import { loadCollectionDraft } from "@/lib/admin/shelves";
import { requireStaffPage } from "@/lib/auth/session";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireStaffPage("products.write");
  const collection = await loadCollectionDraft((await params).id);
  return { title: collection?.draft.title ?? "Collection" };
}

export default async function CollectionPage({ params }: Props) {
  await requireStaffPage("products.write");
  const collection = await loadCollectionDraft((await params).id);
  if (!collection) notFound();
  const { products } = collection.draft;
  const [choices, settings, url, picked] = await Promise.all([productChoices(), getAllSettings(), getRequestSiteUrl(), products.length ? pick("products", { ids: products }) : []]);
  return <CollectionEditor key={collection.id} id={collection.id} start={collection.draft} choices={choices} site={{ name: settings.store.name, url }} picked={picked} />;
}
