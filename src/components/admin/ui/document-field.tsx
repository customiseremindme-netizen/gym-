"use client";

import { ExternalLink, FileText, Trash2 } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { uploadDocumentAction } from "@/app/admin/_actions/media";
import { useToast } from "@/components/ui/toast";
import { ask } from "@/lib/ask";
import { PhotoError, shrinkPhoto } from "@/lib/shrink-photo";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { adInput, FieldShell } from "./fields";
import { IconButton } from "./picker";

const isPdf = (file: File) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

/** A report or certificate: an uploaded PDF or photo, or a link to one. */
export function DocumentField({ label, hint, error, value, onChange, className }: { label: string; hint?: ReactNode; error?: string; value: string; onChange: (url: string) => void; className?: string }) {
  const id = useId();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const own = value.startsWith("/media/");

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", isPdf(file) ? file : await shrinkPhoto(file));
      const answer = (await ask(uploadDocumentAction(form))) as Awaited<ReturnType<typeof uploadDocumentAction>>;
      if (answer.ok && answer.data) onChange(answer.data.url);
      else toast(answer.message ?? "This file could not be uploaded.", { tone: "bad" });
    } catch (problem) {
      toast(problem instanceof PhotoError ? problem.message : "This file could not be uploaded.", { tone: "bad" });
    }
    setBusy(false);
  };

  return (
    <FieldShell id={id} label={label} hint={hint} error={error} className={className}>
      {(bind) =>
        own ? (
          <div className="flex h-10 items-center gap-2 rounded-lg border border-ad-line pl-3 pr-1 md:h-8">
            <FileText aria-hidden className="size-4 shrink-0 text-ad-sub" />
            <a id={id} href={value} target="_blank" rel="noopener" className="inline-flex min-w-0 flex-1 items-center gap-1 text-ad-link hover:underline">
              Open the file
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
            <IconButton label={`Remove: ${label}`} onClick={() => onChange("")}>
              <Trash2 aria-hidden className="size-4" />
            </IconButton>
          </div>
        ) : (
          <div className="flex gap-2">
            <input {...bind} type="url" inputMode="url" placeholder="https://" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className={cn(adInput, "h-10 flex-1 md:h-8")} />
            <Button busy={busy} onClick={() => input.current?.click()} className="shrink-0">
              Upload
            </Button>
            <input
              ref={input}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        )
      }
    </FieldShell>
  );
}
