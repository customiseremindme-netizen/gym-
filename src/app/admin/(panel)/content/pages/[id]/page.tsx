import type { Metadata } from "next";
import { EditPageScreen } from "@/components/admin/content/page-screen";
import { loadPage } from "@/lib/admin/content";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await loadPage("pages", (await params).id))?.draft.title ?? "Pages and policies" };
}

export default async function EditPagesPage({ params }: Props) {
  return <EditPageScreen area="pages" id={(await params).id} />;
}
