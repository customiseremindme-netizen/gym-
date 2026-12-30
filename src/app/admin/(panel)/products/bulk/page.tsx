import type { Metadata } from "next";
import { Table2 } from "lucide-react";
import { redirect } from "next/navigation";
import { BulkEditor } from "@/components/admin/products/bulk-editor";
import { LinkButton } from "@/components/admin/ui/button";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { loadBulk } from "@/lib/admin/bulk";
import { param, type SearchParams } from "@/lib/admin/params";
import { productChoices } from "@/lib/admin/products";
import { requireStaffPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Edit many products" };

export default async function BulkPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage();
  const params = await searchParams;
  const counting = param(params, "count") === "1";
  const can = { products: access.permissions.has("products.write"), stock: access.permissions.has("inventory.write") };
  if (counting ? !can.stock : !can.products) redirect("/admin/no-access");
  const ids = param(params, "ids", 10_000)
    .split(",")
    .filter((id) => /^[0-9a-f-]{36}$/.test(id))
    .slice(0, 250);
  const [products, choices] = await Promise.all([loadBulk(ids, counting), productChoices()]);

  if (!products.length) {
    return (
      <Page title={counting ? "Count the shelf" : "Edit many products"} back={counting ? { href: "/admin/products/inventory", label: "inventory" } : { href: "/admin/products", label: "products" }}>
        <Card>
          <EmptyState icon={Table2} title="Choose products first" action={<LinkButton href={counting ? "/admin/products/inventory" : "/admin/products"}>Go to the list</LinkButton>}>
            Tick them in the list, then choose {counting ? "“Count the shelf”" : "“Edit all”"}.
          </EmptyState>
        </Card>
      </Page>
    );
  }
  return <BulkEditor key={ids.join()} products={products} choices={{ categories: choices.categories, vendors: choices.vendors, types: choices.types }} counting={counting} can={can} />;
}
