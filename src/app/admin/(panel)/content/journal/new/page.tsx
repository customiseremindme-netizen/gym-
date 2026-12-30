import type { Metadata } from "next";
import { NewPageScreen } from "@/components/admin/content/page-screen";
import type { SearchParams } from "@/lib/admin/params";

export const metadata: Metadata = { title: "Add journal post" };

export default async function NewJournalPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <NewPageScreen area="journal" params={await searchParams} />;
}
