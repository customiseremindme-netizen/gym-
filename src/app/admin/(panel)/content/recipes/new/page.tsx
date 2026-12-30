import type { Metadata } from "next";
import { NewPageScreen } from "@/components/admin/content/page-screen";
import type { SearchParams } from "@/lib/admin/params";

export const metadata: Metadata = { title: "Add recipe" };

export default async function NewRecipesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <NewPageScreen area="recipes" params={await searchParams} />;
}
