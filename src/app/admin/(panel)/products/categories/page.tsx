import type { Metadata } from "next";
import { Tags } from "lucide-react";
import { CategoryTree } from "@/components/admin/products/category-tree";
import { LinkButton } from "@/components/admin/ui/button";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { loadCategoryTree } from "@/lib/admin/shelves";
import { requireStaffPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const { access } = await requireStaffPage("products.read");
  const rows = await loadCategoryTree();
  const canWrite = access.permissions.has("products.write");
  const add = canWrite ? (
    <LinkButton href="/admin/products/categories/new" variant="primary">
      Add category
    </LinkButton>
  ) : null;
  return (
    <Page title="Categories" subtitle="The departments of your shop, in the order of the menu" actions={rows.length ? add : undefined}>
      <Card flush>
        {rows.length ? (
          <CategoryTree rows={rows} canWrite={canWrite} />
        ) : (
          <EmptyState icon={Tags} title="Sort your products into departments" action={add ?? undefined}>
            Each category gets its own colour and page, and shows in the menu.
          </EmptyState>
        )}
      </Card>
    </Page>
  );
}
