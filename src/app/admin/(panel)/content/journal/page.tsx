import type { Metadata } from "next";
import { PageList } from "@/components/admin/content/page-list";
import type { SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Journal" };

export default async function JournalListPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("content.write");
  return <PageList area="journal" params={await searchParams} />;
}
