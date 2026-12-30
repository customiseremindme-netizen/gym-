import type { Metadata } from "next";
import { NewPageScreen } from "@/components/admin/content/page-screen";
import type { SearchParams } from "@/lib/admin/params";

export const metadata: Metadata = { title: "Add page" };

export default async function NewPagesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <NewPageScreen area="pages" params={await searchParams} />;
}
