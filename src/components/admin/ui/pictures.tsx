"use client";

import { Check, ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { uploadDocumentAction, uploadPictureAction } from "@/app/admin/_actions/media";
import { useToast } from "@/components/ui/toast";
import type { Picture } from "@/lib/admin/file-types";
import { ask } from "@/lib/ask";
import { photoUrl } from "@/lib/photos/address";
import { PhotoError, shrinkPhoto } from "@/lib/shrink-photo";
import { cn } from "@/lib/utils";
import { Button, Spinner } from "./button";
import { TextField } from "./fields";
import { Modal } from "./modal";
import { SearchBox } from "./picker";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif";

export const isPdf = (file: File) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

/** Sends pictures one after another, and says how far it is. `documents`: PDFs are fine too. */
export function useUpload({ folder, svg, documents, onDone }: { folder: string; svg?: boolean; documents?: boolean; onDone?: (file: Picture) => void }) {
  const toast = useToast();
  const [progress, setProgress] = useState<{ at: number; of: number } | null>(null);
  /** Gives back what arrived. */
  const upload = async (files: Iterable<File>): Promise<Picture[]> => {
    const list = [...files];
    const arrived: Picture[] = [];
    for (const [i, file] of list.entries()) {
      setProgress({ at: i + 1, of: list.length });
      try {
        const form = new FormData();
        const pdf = documents && isPdf(file);
        form.set("file", pdf ? file : await shrinkPhoto(file));
        form.set("folder", folder);
        if (svg) form.set("svg", "1");
        const answer = (await ask(pdf ? uploadDocumentAction(form) : uploadPictureAction(form))) as Awaited<ReturnType<typeof uploadPictureAction>>;
        if (answer.ok && answer.data) {
          arrived.push(answer.data);
          onDone?.(answer.data);
        } else toast(answer.message ?? `${file.name} could not be uploaded.`, { tone: "bad" });
      } catch (error) {
        toast(error instanceof PhotoError ? error.message : `${file.name} could not be uploaded.`, { tone: "bad" });
      }
    }
    setProgress(null);
    return arrived;
  };
  return { busy: progress !== null, progress, upload };
}

export const uploadText = (progress: { at: number; of: number } | null) => (progress ? (progress.of > 1 ? `Uploading ${progress.at} of ${progress.of} …` : "Uploading …") : "");

/** Lets people drop files on a place. */
export function useDrop(onFiles: (files: File[]) => void, disabled?: boolean) {
  const [over, setOver] = useState(false);
  const isFiles = (e: DragEvent) => !disabled && e.dataTransfer.types.includes("Files");
  return {
    over,
    drop: {
      onDragOver: (e: DragEvent) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: DragEvent) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        setOver(false);
        onFiles([...e.dataTransfer.files]);
      },
    },
  };
}

/** A hidden file input with a button that opens it. */
export function UploadButton({ children, onFiles, many, svg, documents, busy, className, variant }: { children: ReactNode; onFiles: (files: File[]) => void; many?: boolean; svg?: boolean; documents?: boolean; busy?: boolean; className?: string; variant?: "primary" | "secondary" | "quiet" }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant={variant} busy={busy} className={className} onClick={() => input.current?.click()}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept={[ACCEPT, svg && "image/svg+xml", documents && "application/pdf"].filter(Boolean).join(",")}
        multiple={many}
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </>
  );
}

/** Chooses pictures from the library, or uploads new ones into it. */
export function PictureLibrary(props: { open: boolean; onClose: () => void; onChoose: (pictures: Picture[]) => void; many?: boolean; folder?: string; svg?: boolean; title?: string }) {
  return props.open ? <LibraryBody {...props} /> : null;
}

function LibraryBody({ onClose, onChoose, many, folder = "uploads", svg, title }: Parameters<typeof PictureLibrary>[0]) {
  const [q, setQ] = useState("");
  const [pages, setPages] = useState(1);
  const [state, setState] = useState<{ key: string; pictures: Picture[]; more: boolean; failed: boolean }>({ key: "", pictures: [], more: false, failed: false });
  const [fresh, setFresh] = useState<Picture[]>([]);
  const [picked, setPicked] = useState<Picture[]>([]);
  const key = `${q}:${pages}`;

  useEffect(() => {
    const stop = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const res = await fetch(`/api/admin/files?${new URLSearchParams({ q, page: String(pages) })}`, { signal: stop.signal, cache: "no-store" });
          if (!res.ok) throw new Error(String(res.status));
          const data = (await res.json()) as { pictures: Picture[]; more: boolean };
          setState((now) => ({ key, pictures: pages === 1 ? data.pictures : [...now.pictures, ...data.pictures.filter((p) => !now.pictures.some((n) => n.id === p.id))], more: data.more, failed: false }));
        } catch {
          if (!stop.signal.aborted) setState((now) => ({ ...now, key, failed: true }));
        }
      },
      q ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [key, q, pages]);

  const toggle = (p: Picture) => setPicked((now) => (now.some((n) => n.id === p.id) ? now.filter((n) => n.id !== p.id) : many ? [...now, p] : [p]));
  const { busy, progress, upload } = useUpload({
    folder,
    svg,
    onDone: (p) => {
      setFresh((now) => [p, ...now]);
      setPicked((now) => (many ? [...now, p] : [p]));
    },
  });
  const { over, drop } = useDrop(upload, busy);
  const loading = state.key !== key;
  const shown = [...fresh, ...state.pictures.filter((p) => !fresh.some((f) => f.id === p.id))];

  return (
    <Modal
      open
      onClose={onClose}
      title={title ?? (many ? "Choose pictures" : "Choose a picture")}
      size="lg"
      flush
      footer={
        <>
          <span className="mr-auto text-ad-sub">{busy ? uploadText(progress) : many && picked.length ? `${picked.length} chosen` : ""}</span>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!picked.length || busy} onClick={() => onChoose(picked)}>
            Done
          </Button>
        </>
      }
    >
      <div {...drop} className={cn("min-h-[55dvh]", over && "bg-ad-info/40")}>
        <div className="sticky top-0 z-10 flex gap-2 border-b border-ad-line bg-white p-3">
          <div className="min-w-0 flex-1">
            <SearchBox
              label="Search pictures"
              value={q}
              busy={loading}
              onChange={(v) => {
                setQ(v);
                setPages(1);
              }}
            />
          </div>
          <UploadButton onFiles={upload} many={many} svg={svg} busy={busy}>
            Upload
          </UploadButton>
        </div>
        {shown.length ? (
          <ul className="grid grid-cols-3 gap-2.5 p-3 sm:grid-cols-5">
            {shown.map((p) => {
              const at = picked.findIndex((n) => n.id === p.id);
              return (
                <li key={p.id}>
                  <button type="button" aria-pressed={at >= 0} title={p.name} onClick={() => toggle(p)} className={cn("group relative block w-full rounded-lg border p-1 text-left hover:border-ad-edge", at >= 0 ? "border-ad-link ring-1 ring-ad-link" : "border-ad-line")}>
                    <span className="checks grid aspect-square place-items-center overflow-hidden rounded-md">
                      {/* eslint-disable-next-line @next/next/no-img-element -- our own photo route already makes the right size */}
                      <img src={photoUrl(p.url, 256)} alt={p.alt || p.name} loading="lazy" decoding="async" className="size-full object-contain" />
                    </span>
                    <span className="mt-1 block truncate px-0.5 text-xs text-ad-sub">{p.alt || p.name}</span>
                    {at >= 0 ? (
                      <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-ad-link text-xs font-semibold text-white">{many ? at + 1 : <Check aria-hidden className="size-3.5" strokeWidth={3} />}</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : loading ? null : (
          <p className="px-6 py-16 text-center text-ad-sub">{state.failed ? "The pictures could not be loaded. Please try again." : q ? "No picture matches." : "No pictures yet. Upload one, or drop it here."}</p>
        )}
        {state.more && !loading ? (
          <div className="pb-4 text-center">
            <Button onClick={() => setPages((n) => n + 1)}>Show more</Button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export type ChosenPicture = { url: string; alt: string };

/** One picture with its description: for a category, a page, the logo … */
export function PictureField({
  label,
  labelHidden,
  hint,
  error,
  value,
  onChange,
  folder,
  svg,
  wide,
  altHint,
  noAlt,
}: {
  label: string;
  labelHidden?: boolean;
  hint?: ReactNode;
  error?: string;
  value: ChosenPicture;
  onChange: (value: ChosenPicture, picture?: Picture) => void;
  folder: string;
  svg?: boolean;
  /** A wide frame, for headers and share pictures. */
  wide?: boolean;
  altHint?: string;
  /** Leaves out the description (when it is clear anyway, like for a logo). */
  noAlt?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const take = (p: Picture) => onChange({ url: p.url, alt: value.alt || p.alt }, p);
  const { busy, progress, upload } = useUpload({ folder, svg, onDone: take });
  const { over, drop } = useDrop((files) => upload(files.slice(0, 1)), busy);
  return (
    <div role="group" aria-labelledby={id} className="min-w-0">
      <p id={id} className={cn("mb-1", labelHidden && "sr-only")}>
        {label}
      </p>
      {value.url ? (
        <div {...drop} className={cn("overflow-hidden rounded-lg border border-ad-line", over && "border-ad-link bg-ad-info/40")}>
          <div className={cn("checks relative", wide ? "aspect-[5/2]" : "aspect-[4/3]")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- our own photo route already makes the right size */}
            <img src={photoUrl(value.url, 640)} alt={value.alt} className="absolute inset-0 size-full object-contain" />
          </div>
          <div className="flex gap-2 border-t border-ad-line bg-white p-2">
            <Button onClick={() => setOpen(true)} busy={busy} className="flex-1">
              Change
            </Button>
            <Button size="icon" aria-label="Remove the picture" title="Remove the picture" onClick={() => onChange({ url: "", alt: "" })}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        </div>
      ) : (
        <div {...drop} className={cn("grid place-items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center", over ? "border-ad-link bg-ad-info/40" : "border-[#b5b5b5] bg-ad-fill/60")}>
          {busy ? <Spinner className="size-5 text-ad-sub" /> : <ImagePlus aria-hidden className="size-5 text-ad-sub" strokeWidth={1.6} />}
          <div className="flex flex-wrap justify-center gap-2">
            <UploadButton onFiles={(files) => upload(files.slice(0, 1))} svg={svg} busy={busy}>
              Upload a picture
            </UploadButton>
            <Button variant="quiet" onClick={() => setOpen(true)}>
              Choose from library
            </Button>
          </div>
          {busy ? <p className="text-ad-sub">{uploadText(progress)}</p> : null}
        </div>
      )}
      {error ? (
        <p className="mt-1 text-ad-bad-ink" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-ad-sub">{hint}</p>
      ) : null}
      {value.url && !noAlt ? (
        <TextField className="mt-3" label="What the picture shows" hint={altHint ?? "Read aloud to people who can't see it, and used by Google."} value={value.alt} onChange={(alt) => onChange({ ...value, alt })} maxLength={200} />
      ) : null}
      <PictureLibrary
        open={open}
        onClose={() => setOpen(false)}
        folder={folder}
        svg={svg}
        onChoose={([p]) => {
          if (p) onChange({ url: p.url, alt: p.alt || value.alt }, p);
          setOpen(false);
        }}
      />
    </div>
  );
}
