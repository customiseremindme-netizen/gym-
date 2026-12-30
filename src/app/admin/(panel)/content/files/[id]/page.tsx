import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileEditor } from "@/components/admin/content/files";
import { loadFile } from "@/lib/admin/files";
import { whenText } from "@/lib/admin/format";
import { requireStaffPage } from "@/lib/auth/session";
import { getRequestSiteUrl } from "@/lib/site-url";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "File" };

export default async function FilePage({ params }: Props) {
  await requireStaffPage("media.write");
  const [file, site] = await Promise.all([loadFile((await params).id), getRequestSiteUrl()]);
  if (!file) notFound();
  return <FileEditor key={file.id} file={file} site={site} added={file.createdAt ? whenText(file.createdAt) : ""} />;
}
