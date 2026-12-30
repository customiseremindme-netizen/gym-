import { BookOpen, CookingPot, FileText } from "lucide-react";
import { deletePagesAction, showPagesAction } from "@/app/admin/_actions/content";
import { loadPageList, pageTags, type PageListRow } from "@/lib/admin/content";
import { whenText } from "@/lib/admin/format";
import type { SearchParams } from "@/lib/admin/params";
import { PAGE_AREAS, type PageArea } from "@/lib/cms/page-draft";
import { formatDate } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { LinkButton } from "../ui/button";
import { IndexFilters } from "../ui/index-filters";
import { IndexTable } from "../ui/index-table";
import { Card, EmptyState, Page } from "../ui/page";
import { Pager } from "../ui/pager";
import { Thumb } from "../ui/thumb";
import { PageBadge } from "./page-badge";

const WORDS = {
  pages: { subtitle: "About you, delivery, returns, privacy and more", add: "Add page", search: "Search pages", icon: FileText, empty: "Tell people who you are", hint: "Pages for your story, your farmers or a campaign." },
  recipes: { subtitle: "Their ingredients can go into the basket with one tap", add: "Add recipe", search: "Search recipes", icon: CookingPot, empty: "Give people a reason to cook", hint: "Link the ingredients to your products, and customers can buy them all at once." },
  journal: { subtitle: "Stories and guides about your food", add: "Add post", search: "Search posts", icon: BookOpen, empty: "Write your first post", hint: "Where your food comes from, how to store it, what the labels mean." },
};

/** The list of pages and policies, of recipes or of journal posts. */
export async function PageList({ area, params }: { area: PageArea; params: SearchParams }) {
  const words = WORDS[area];
  const { path, title } = PAGE_AREAS[area];
  const [{ rows, total, any, page, size }, tags] = await Promise.all([loadPageList(area, params), area === "pages" ? [] : pageTags(area)]);
  const dated = area !== "pages";
  const add = (
    <LinkButton href={`${path}/new`} variant="primary">
      {words.add}
    </LinkButton>
  );
  const badges = (r: PageListRow) => (
    <>
      <PageBadge state={r.state} since={r.shownSince} />
      {r.toRead ? <Badge tone="wait">Please read</Badge> : null}
    </>
  );
  return (
    <Page title={title} subtitle={words.subtitle} width="full" actions={any ? add : undefined}>
      <Card flush>
        {any === 0 ? (
          <EmptyState icon={words.icon} title={words.empty} action={add}>
            {words.hint}
          </EmptyState>
        ) : (
          <>
            <IndexFilters
              tabs={[{ label: "All", value: "" }, ...(dated ? [{ label: "In the shop", value: "shown" }] : [{ label: "Pages", value: "pages" }, { label: "Policies", value: "policies" }]), { label: "Hidden", value: "hidden" }]}
              search={words.search}
              filters={tags.length ? [{ param: "tag", label: "Tag", options: tags.map((t) => ({ value: t, label: t })) }] : []}
              sorts={[
                { value: "title", label: "Title, A to Z" },
                { value: "title-za", label: "Title, Z to A" },
                ...(dated
                  ? [
                      { value: "newest", label: "Newest first" },
                      { value: "oldest", label: "Oldest first" },
                    ]
                  : []),
                { value: "updated", label: "Changed last" },
              ]}
              defaultSort={dated ? "newest" : "title"}
            />
            {rows.length === 0 ? (
              <EmptyState title="Nothing found">Try other words, or choose another tab.</EmptyState>
            ) : (
              <IndexTable
                label={title}
                columns={[
                  { key: "title", label: "Title", sort: ["title", "title-za"] },
                  { key: "state", label: "Shop" },
                  dated ? { key: "date", label: "Date", sort: ["newest", "oldest"] } : { key: "path", label: "Address" },
                  { key: "updated", label: "Changed" },
                ]}
                bulk={[
                  { label: "Show in the shop", run: showPagesAction.bind(null, true) },
                  { label: "Hide", run: showPagesAction.bind(null, false) },
                  { label: "Delete", run: deletePagesAction, tone: "critical", confirm: { title: "Delete {n}?", text: "They disappear from the shop, and links to them stop working.", button: "Delete", tone: "critical" } },
                ]}
                rows={rows.map((r) => ({
                  id: r.id,
                  label: r.title,
                  href: `${path}/${r.id}`,
                  cells: {
                    title: (
                      <span className="flex min-w-60 items-center gap-3">
                        {dated ? <Thumb url={r.cover} name={r.title} /> : null}
                        <span>
                          <span className="font-semibold">{r.title}</span>
                          {r.tags.length ? <span className="block text-ad-sub">{r.tags.join(", ")}</span> : null}
                        </span>
                      </span>
                    ),
                    state: <span className="flex flex-wrap gap-1.5">{badges(r)}</span>,
                    date: r.shownSince ? formatDate(r.shownSince) : "",
                    path: <span className="text-ad-sub">{r.path}</span>,
                    updated: whenText(r.updatedAt),
                  },
                  small: (
                    <span className="flex items-center gap-3">
                      {dated ? <Thumb url={r.cover} name={r.title} /> : null}
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{r.title}</span>
                        <span className="block truncate text-ad-sub">{dated ? (r.shownSince ? formatDate(r.shownSince) : "No date yet") : r.path}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">{badges(r)}</span>
                    </span>
                  ),
                }))}
              />
            )}
            <Pager path={path} params={params} page={page} size={size} total={total} />
          </>
        )}
      </Card>
    </Page>
  );
}
