import type { Metadata } from "next";
import { EditPageScreen } from "@/components/admin/content/page-screen";
import { loadPage } from "@/lib/admin/content";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await loadPage("journal", (await params).id))?.draft.title ?? "Journal" };
}

export default async function EditJournalPage({ params }: Props) {
  return <EditPageScreen area="journal" id={(await params).id} />;
}
