"use client";

import { FileText, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { deleteFilesAction, describePictureAction } from "@/app/admin/_actions/media";
import { useToast } from "@/components/ui/toast";
import { fileSize } from "@/lib/admin/file-types";
import type { FileRow } from "@/lib/admin/files";
import { photoUrl } from "@/lib/photos/address";
import { cn, pluralize } from "@/lib/utils";
import { ActionButton } from "../ui/action-button";
import { adButton } from "../ui/button";
import { CopyLine } from "../ui/copy";
import { TextField } from "../ui/fields";
import { SaveBar, useAdminForm } from "../ui/form";
import { Card, Columns, Facts, Page } from "../ui/page";
import { uploadText, UploadButton, useDrop, useUpload } from "../ui/pictures";

/** The Files page takes files anywhere on it; the button opens the file chooser. */
export function FileDrop({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const { busy, progress, upload } = useUpload({ folder: "uploads", documents: true });
  const take = async (files: File[]) => {
    const added = await upload(files);
    if (added.length) toast(`${pluralize(added.length, "file")} added.`);
    router.refresh();
  };
  const { over, drop } = useDrop(take, busy);
  return (
    <div {...drop} className="relative">
      <Page
        title={title}
        subtitle={subtitle}
        width="full"
        actions={
          <>
            {busy ? <span className="text-ad-sub">{uploadText(progress)}</span> : null}
            <UploadButton variant="primary" many documents busy={busy} onFiles={take}>
              Upload files
            </UploadButton>
          </>
        }
      >
        {children}
      </Page>
      {over ? (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-xl border-2 border-dashed border-ad-link bg-ad-info/80">
          <p className="flex items-center gap-2 text-base font-semibold">
            <Upload aria-hidden className="size-5" /> Drop your files here
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function FileEditor({ file, site, added }: { file: FileRow; site: string; added: string }) {
  const form = useAdminForm({ initial: { alt: file.alt }, save: (v: { alt: string }) => describePictureAction(file.id, v.alt) });
  return (
    <Page
      title={file.name}
      back={{ href: "/admin/content/files", label: "files" }}
      width="wide"
      actions={
        <>
          <a href={file.url} target="_blank" rel="noreferrer" className={adButton()}>
            Open
          </a>
          <ActionButton
            variant="quiet-critical"
            action={() => deleteFilesAction([file.id])}
            goTo="/admin/content/files"
            disabled={file.usedIn.length > 0}
            title={file.usedIn.length ? "Still used, see below" : undefined}
            confirm={{ title: `Delete ${file.name}?`, text: "This can't be undone.", button: "Delete", tone: "critical" }}
          >
            Delete
          </ActionButton>
        </>
      }
    >
      <SaveBar form={form} />
      <Columns
        aside={
          <>
            <Card title="About this file">
              <Facts
                items={[
                  { label: "Kind", value: file.isDocument ? "Document (PDF)" : `Picture (${file.url.split(".").pop()!.toUpperCase()})` },
                  { label: "Size", value: fileSize(file.bytes) || "Unknown" },
                  ...(file.width && file.height ? [{ label: "Pixels", value: `${file.width} × ${file.height}` }] : []),
                  { label: "Added", value: added },
                ]}
              />
              <p className="mb-1 mt-4">Address</p>
              <CopyLine text={`${site}${file.url}`} label="Address of the file" />
            </Card>
            <Card title={file.usedIn.length ? `Used in ${pluralize(file.usedIn.length, "place")}` : "Not used anywhere"}>
              {file.usedIn.length ? (
                <ul className="grid gap-1.5">
                  {file.usedIn.slice(0, 12).map((place) => (
                    <li key={place}>{place}</li>
                  ))}
                  {file.usedIn.length > 12 ? <li className="text-ad-sub">and {file.usedIn.length - 12} more</li> : null}
                </ul>
              ) : (
                <p className="text-ad-sub">You can delete it, or choose it wherever you add a picture.</p>
              )}
            </Card>
          </>
        }
      >
        <Card flush>
          {file.isDocument ? (
            <a href={file.url} target="_blank" rel="noreferrer" className="grid place-items-center gap-2 px-4 py-20 text-ad-sub hover:text-ad-text">
              <FileText aria-hidden className="size-10" strokeWidth={1.4} />
              Open the document
            </a>
          ) : (
            <div className={cn("grid place-items-center overflow-hidden rounded-t-xl", file.hasAlpha ? "checks" : "bg-ad-fill")}>
              {/* eslint-disable-next-line @next/next/no-img-element -- our own photo route already makes the right size */}
              <img src={photoUrl(file.url, 1200)} alt={file.alt} className="max-h-[60vh] w-auto max-w-full" />
            </div>
          )}
          {file.isDocument ? null : (
            <div className="border-t border-ad-line p-4">
              <TextField label="What the picture shows" {...form.field("alt")} maxLength={200} placeholder="Red rice in a wooden bowl" hint="Read aloud to people who can't see it, and used by Google. Places that use this picture without a text of their own get it too." />
            </div>
          )}
        </Card>
      </Columns>
    </Page>
  );
}
