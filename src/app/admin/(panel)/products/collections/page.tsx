import type { Metadata } from "next";
import { Layers } from "lucide-react";
import { deleteCollectionsAction, showCollectionsAction } from "@/app/admin/_actions/shelves";
import { Badge } from "@/components/admin/ui/badge";
import { LinkButton } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { Thumb } from "@/components/admin/ui/thumb";
import { Plot } from "@/components/ui/plot";
import type { SearchParams } from "@/lib/admin/params";
import { loadCollections, type CollectionRow } from "@/lib/admin/shelves";
import { requireStaffPage } from "@/lib/auth/session";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Collections" };

/** Its picture, or its colour. */
const Look = ({ row }: { row: CollectionRow }) => (row.image ? <Thumb url={row.image} name={row.title} /> : <Plot tone={row.tone} pattern="dots" scale={0.6} className="size-10 shrink-0 rounded-lg" />);

const kindText = (kind: string) => (kind === "smart" ? "By rules" : "Chosen by hand");

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("products.read");
  const params = await searchParams;
  const { rows, total, any, page, size } = await loadCollections(params);
  const canWrite = access.permissions.has("products.write");
  const add = canWrite ? (
    <LinkButton href="/admin/products/collections/new" variant="primary">
      Add collection
    </LinkButton>
  ) : null;
  return (
    <Page title="Collections" subtitle="Groups of products for the menu, the homepage and campaigns" width="full" actions={any ? add : undefined}>
      <Card flush>
        {any === 0 ? (
          <EmptyState icon={Layers} title="Group products that belong together" action={add ?? undefined}>
            For example gifts, new arrivals or everything under ₹99. Collections can fill themselves by rules.
          </EmptyState>
        ) : (
          <>
            <IndexFilters
              tabs={[
                { label: "All", value: "" },
                { label: "Chosen by hand", value: "manual" },
                { label: "By rules", value: "smart" },
                { label: "Hidden", value: "hidden" },
              ]}
              search="Search collections"
              filters={[]}
              sorts={[
                { value: "title", label: "Name, A to Z" },
                { value: "title-za", label: "Name, Z to A" },
                { value: "updated", label: "Changed last" },
              ]}
              defaultSort="title"
            />
            {rows.length === 0 ? (
              <EmptyState title="No collections found">Try other words, or choose another tab.</EmptyState>
            ) : (
              <IndexTable
                label="Collections"
                columns={[
                  { key: "title", label: "Collection", sort: ["title", "title-za"] },
                  { key: "products", label: "Products", align: "right" },
                  { key: "kind", label: "Filled" },
                  { key: "state", label: "Shop" },
                ]}
                bulk={
                  canWrite
                    ? [
                        { label: "Show in the shop", run: showCollectionsAction.bind(null, true) },
                        { label: "Hide", run: showCollectionsAction.bind(null, false) },
                        { label: "Delete", run: deleteCollectionsAction, tone: "critical", confirm: { title: "Delete {n}?", text: "The products in them stay in your shop. Links to these collections stop working.", button: "Delete", tone: "critical" } },
                      ]
                    : []
                }
                rows={rows.map((c) => ({
                  id: c.id,
                  label: c.title,
                  href: canWrite ? `/admin/products/collections/${c.id}` : undefined,
                  cells: {
                    title: (
                      <span className="flex min-w-56 items-center gap-3">
                        <Look row={c} />
                        <span className="font-semibold">{c.title}</span>
                      </span>
                    ),
                    products: c.products,
                    kind: kindText(c.kind),
                    state: c.active ? <Badge tone="good">Shown</Badge> : <Badge>Hidden</Badge>,
                  },
                  small: (
                    <span className="flex items-center gap-3">
                      <Look row={c} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{c.title}</span>
                        <span className="block text-ad-sub">
                          {pluralize(c.products, "product")}, {kindText(c.kind).toLowerCase()}
                        </span>
                      </span>
                      {c.active ? null : <Badge>Hidden</Badge>}
                    </span>
                  ),
                }))}
              />
            )}
            <Pager path="/admin/products/collections" params={params} page={page} size={size} total={total} />
          </>
        )}
      </Card>
    </Page>
  );
}
