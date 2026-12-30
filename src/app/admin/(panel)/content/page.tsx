import type { Metadata } from "next";
import { BookOpen, ChevronRight, CookingPot, FileText, Images, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { PageBadge } from "@/components/admin/content/page-badge";
import { TextLink } from "@/components/admin/ui/button";
import { Banner, Card, Page, Stack } from "@/components/admin/ui/page";
import { contentOverview } from "@/lib/admin/content";
import { fileSize } from "@/lib/admin/file-types";
import { whenText } from "@/lib/admin/format";
import { requireStaffPage } from "@/lib/auth/session";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Content" };

export default async function ContentPage() {
  const { access } = await requireStaffPage("content.write");
  const { pages, recipes, journal, faqs, files, recent, toRead } = await contentOverview();
  const hidden = (n: number) => (n ? `, ${n} hidden` : "");
  const areas = [
    { href: "/admin/content/pages", icon: FileText, title: "Pages and policies", text: "About you, delivery, returns, privacy", count: `${pluralize(pages.total, "page")}${hidden(pages.hidden)}` },
    { href: "/admin/content/recipes", icon: CookingPot, title: "Recipes", text: "With ingredients customers can buy at once", count: `${pluralize(recipes.total, "recipe")}${hidden(recipes.hidden)}` },
    { href: "/admin/content/journal", icon: BookOpen, title: "Journal", text: "Stories and guides about your food", count: `${pluralize(journal.total, "post")}${hidden(journal.hidden)}` },
    { href: "/admin/content/faqs", icon: MessageCircleQuestion, title: "FAQs", text: "Short answers to common questions", count: `${pluralize(faqs.total, "question")}${hidden(faqs.hidden)}` },
    ...(access.permissions.has("media.write") ? [{ href: "/admin/content/files", icon: Images, title: "Files", text: "Your pictures and documents", count: files.total ? `${pluralize(files.total, "file")}, ${fileSize(files.bytes)}` : "Nothing uploaded yet" }] : []),
  ];
  return (
    <Page title="Content" subtitle="Everything people read in your shop, apart from the products">
      <Stack>
        {toRead.length ? (
          <Banner tone="warn" title={`${pluralize(toRead.length, "policy", "policies")} to read before you open`}>
            They&apos;re starting texts. Make sure they match how you work:{" "}
            {toRead.map((p, i) => (
              <span key={p.id}>
                {i ? ", " : ""}
                <Link href={`/admin/content/pages/${p.id}`} className="font-semibold underline underline-offset-2">
                  {p.title}
                </Link>
              </span>
            ))}
            .
          </Banner>
        ) : null}
        <Card flush>
          <ul>
            {areas.map((a) => (
              <li key={a.href} className="border-b border-ad-line last:border-0">
                <Link href={a.href} className="flex items-center gap-4 px-4 py-3.5 hover:bg-ad-hover">
                  <a.icon aria-hidden className="size-5 shrink-0 text-ad-sub" strokeWidth={1.7} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{a.title}</span>
                    <span className="block text-ad-sub">{a.text}</span>
                    <span className="block text-ad-sub sm:hidden">{a.count}</span>
                  </span>
                  <span className="shrink-0 text-ad-sub max-sm:hidden">{a.count}</span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-ad-sub" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        {recent.length ? (
          <Card title="Changed last">
            <ul className="grid gap-2.5">
              {recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <TextLink href={r.href}>{r.title}</TextLink>
                  {r.state === "live" ? null : <PageBadge state={r.state} since={r.shownSince} />}
                  <span className="text-ad-sub sm:ml-auto">
                    {whenText(r.updatedAt)}
                    {r.by ? `, ${r.by}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </Stack>
    </Page>
  );
}
