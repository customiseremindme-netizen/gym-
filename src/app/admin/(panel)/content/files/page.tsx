import type { Metadata } from "next";
import { FileText, Images } from "lucide-react";
import { deleteFilesAction } from "@/app/admin/_actions/media";
import { FileDrop } from "@/components/admin/content/files";
import { Badge } from "@/components/admin/ui/badge";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { IndexTable } from "@/components/admin/ui/index-table";
import { Card, EmptyState } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { Thumb } from "@/components/admin/ui/thumb";
import { fileSize } from "@/lib/admin/file-types";
import { loadFiles, type FileRow } from "@/lib/admin/files";
import { whenText } from "@/lib/admin/format";
import type { SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Files" };

const Look = ({ file }: { file: FileRow }) =>
  file.isDocument ? (
    <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-ad-line bg-white">
      <FileText aria-hidden className="size-5 text-ad-sub" strokeWidth={1.6} />
    </span>
  ) : (
    <Thumb url={file.url} name={file.name} />
  );

const about = (f: FileRow) => (f.isDocument ? "Document" : f.alt || <span className="text-ad-warn-ink">No description yet</span>);

export default async function FilesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("media.write");
  const params = await searchParams;
  const { rows, total, any, bytes, page, size } = await loadFiles(params);
  return (
    <FileDrop title="Files" subtitle={any ? `${pluralize(any, "file")}, ${fileSize(bytes)} together` : "Pictures and documents for your shop"}>
      <Card flush>
        {any === 0 ? (
          <EmptyState icon={Images} title="Your pictures live here">
            Upload pictures and PDF reports, or drop them on this page. Pictures you add to products and pages appear here by themselves.
          </EmptyState>
        ) : (
          <>
            <IndexFilters
              tabs={[
                { label: "All", value: "" },
                { label: "Pictures", value: "pictures" },
                { label: "Documents", value: "documents" },
                { label: "Without description", value: "undescribed" },
                { label: "Not used", value: "unused" },
              ]}
              search="Search files"
              filters={[]}
              sorts={[
                { value: "newest", label: "Newest first" },
                { value: "oldest", label: "Oldest first" },
                { value: "name", label: "Name, A to Z" },
                { value: "largest", label: "Largest first" },
              ]}
              defaultSort="newest"
            />
            {rows.length === 0 ? (
              <EmptyState title="Nothing found">Try other words, or choose another tab.</EmptyState>
            ) : (
              <IndexTable
                label="Files"
                columns={[
                  { key: "name", label: "File" },
                  { key: "about", label: "Shows" },
                  { key: "used", label: "Used in" },
                  { key: "size", label: "Size", align: "right" },
                  { key: "added", label: "Added", sort: ["newest", "oldest"] },
                ]}
                bulk={[{ label: "Delete", run: deleteFilesAction, tone: "critical", confirm: { title: "Delete {n}?", text: "Files that are still used somewhere are kept. This can't be undone.", button: "Delete", tone: "critical" } }]}
                rows={rows.map((f) => ({
                  id: f.id,
                  label: f.name,
                  href: `/admin/content/files/${f.id}`,
                  cells: {
                    name: (
                      <span className="flex min-w-56 items-center gap-3">
                        <Look file={f} />
                        <span className="max-w-72 break-words font-semibold">{f.name}</span>
                      </span>
                    ),
                    about: <span className="block max-w-72">{about(f)}</span>,
                    used: f.usedIn.length ? pluralize(f.usedIn.length, "place") : <Badge>Not used</Badge>,
                    size: fileSize(f.bytes),
                    added: f.createdAt ? whenText(f.createdAt) : "",
                  },
                  small: (
                    <span className="flex items-center gap-3">
                      <Look file={f} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{f.name}</span>
                        <span className="block truncate text-ad-sub">{about(f)}</span>
                      </span>
                      {f.usedIn.length ? null : <Badge>Not used</Badge>}
                    </span>
                  ),
                }))}
              />
            )}
            <Pager path="/admin/content/files" params={params} page={page} size={size} total={total} />
          </>
        )}
      </Card>
    </FileDrop>
  );
}
