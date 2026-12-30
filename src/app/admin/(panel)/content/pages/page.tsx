import type { Metadata } from "next";
import { PageList } from "@/components/admin/content/page-list";
import type { SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Pages and policies" };

export default async function PagesListPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("content.write");
  return <PageList area="pages" params={await searchParams} />;
}
