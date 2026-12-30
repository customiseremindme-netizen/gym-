import type { Metadata } from "next";
import { EditPageScreen } from "@/components/admin/content/page-screen";
import { loadPage } from "@/lib/admin/content";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await loadPage("recipes", (await params).id))?.draft.title ?? "Recipes" };
}

export default async function EditRecipesPage({ params }: Props) {
  return <EditPageScreen area="recipes" id={(await params).id} />;
}
