import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductEditor } from "@/components/admin/products/editor";
import { pick } from "@/lib/admin/pick";
import { loadProductDraft, neighbours, productChoices } from "@/lib/admin/products";
import { requireStaffPage } from "@/lib/auth/session";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";

type Props = { params: Promise<{ id: string }> };

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireStaffPage("products.read");
  const { id } = await params;
  const product = isId(id) ? await loadProductDraft(id) : null;
  return { title: product?.draft.title ?? "Product" };
}

export default async function ProductPage({ params }: Props) {
  const { access } = await requireStaffPage("products.write");
  const { id } = await params;
  const product = isId(id) ? await loadProductDraft(id) : null;
  if (!product) notFound();
  const [choices, settings, url, pairs, around] = await Promise.all([
    productChoices(),
    getAllSettings(),
    getRequestSiteUrl(),
    product.draft.pairs_with.length ? pick("products", { ids: product.draft.pairs_with }) : [],
    neighbours(id, product.draft.title),
  ]);
  return (
    <ProductEditor
      key={product.id}
      product={{ id: product.id, demo: product.demo, waiting: product.waiting, sold: product.sold, publishedAt: product.publishedAt }}
      // Products deleted since then can't be suggested any more.
      start={{ ...product.draft, pairs_with: pairs.map((p) => p.id) }}
      choices={choices}
      site={{ name: settings.store.name, url }}
      canStock={access.permissions.has("inventory.write")}
      pairs={pairs}
      around={around}
    />
  );
}
