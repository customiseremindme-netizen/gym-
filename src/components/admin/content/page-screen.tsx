import { notFound } from "next/navigation";
import { linkedProducts, loadPage, pageTags } from "@/lib/admin/content";
import { whenInText } from "@/lib/admin/format";
import { param, type SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { blankPage, PAGE_AREAS, type PageArea, type PageDraft } from "@/lib/cms/page-draft";
import { storeTokenValues } from "@/lib/cms/tokens";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { PageEditor } from "./page-editor";

const around = async (area: PageArea, draft: PageDraft) => {
  const [settings, url, tags, products] = await Promise.all([getAllSettings(), getRequestSiteUrl(), pageTags(area), linkedProducts(draft)]);
  return { site: { name: settings.store.name, url }, words: storeTokenValues(settings), tags, products };
};

/** A new page, recipe or post; with ?from=… it starts as a copy. */
export async function NewPageScreen({ area, params }: { area: PageArea; params: SearchParams }) {
  const { access } = await requireStaffPage("content.write");
  const from = param(params, "from", 36);
  const original = from ? await loadPage(area, from) : null;
  const kind = param(params, "kind") === "policy" && area === "pages" ? "policy" : PAGE_AREAS[area].kinds[0]!;
  const start: PageDraft = original ? { ...original.draft, title: `${original.draft.title} (copy)`, slug: "", day: "", live: false, later: false, approved: true } : blankPage(kind);
  return <PageEditor key={from || "new"} page={null} start={start} canApprove={access.permissions.has("settings.write")} {...await around(area, start)} />;
}

export async function EditPageScreen({ area, id }: { area: PageArea; id: string }) {
  const { access } = await requireStaffPage("content.write");
  const found = await loadPage(area, id);
  if (!found) notFound();
  const { draft, ...page } = found;
  const changed = `Changed ${whenInText(page.updatedAt)}${page.updatedBy ? ` by ${page.updatedBy}` : ""}`;
  return <PageEditor key={id} page={page} start={draft} changed={changed} canApprove={access.permissions.has("settings.write")} {...await around(area, draft)} />;
}
