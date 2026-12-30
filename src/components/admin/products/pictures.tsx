"use client";

import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Picture } from "@/lib/admin/file-types";
import { photoUrl } from "@/lib/photos/address";
import type { PictureDraft } from "@/lib/products/draft";
import { freshKey } from "@/lib/products/packs";
import { cn } from "@/lib/utils";
import { Button, Spinner } from "../ui/button";
import { ChoiceField, SelectField, TextField } from "../ui/fields";
import { Modal } from "../ui/modal";
import { Card } from "../ui/page";
import { PictureLibrary, UploadButton, uploadText, useDrop, useUpload } from "../ui/pictures";

const MAX = 30;

const toDraft = (p: Picture): PictureDraft => ({ key: freshKey(), id: null, url: p.url, alt: p.alt, kind: p.hasAlpha ? "cutout" : "photo", width: p.width, height: p.height, pack: "" });

/** The pictures of a product: drop files, put them in order, describe them. The first one is the main picture. */
export function PicturesCard({ pictures, onChange, packs, title, error }: { pictures: PictureDraft[]; onChange: (update: (now: PictureDraft[]) => PictureDraft[]) => void; packs: { key: string; label: string }[]; title: string; error?: string }) {
  const [library, setLibrary] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const { busy, progress, upload } = useUpload({ folder: "products", onDone: (p) => onChange((now) => [...now, toDraft(p)].slice(0, MAX)) });
  const { over, drop } = useDrop(upload, busy);

  const move = (key: string, to: number) =>
    onChange((now) => {
      const from = now.findIndex((p) => p.key === key);
      if (from < 0 || to < 0 || to >= now.length || from === to) return now;
      const next = [...now];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  const at = pictures.findIndex((p) => p.key === editing);
  const open = pictures[at];
  const change = (patch: Partial<PictureDraft>) => onChange((now) => now.map((p) => (p.key === editing ? { ...p, ...patch } : p)));

  return (
    <Card
      title="Pictures"
      actions={
        pictures.length ? (
          <Button variant="link" onClick={() => setLibrary(true)}>
            Choose from library
          </Button>
        ) : undefined
      }
    >
      <div {...drop} className={cn("rounded-lg", over && "ring-2 ring-ad-link")}>
        {pictures.length ? (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {pictures.map((p, i) => (
              <li
                key={p.key}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", p.key);
                  setHeld(p.key);
                }}
                onDragOver={(e) => {
                  if (!held) return;
                  e.preventDefault();
                  if (held !== p.key) move(held, i);
                }}
                onDrop={(e) => {
                  if (held) e.preventDefault();
                }}
                onDragEnd={() => setHeld(null)}
                className={cn("relative", i === 0 && "col-span-2 row-span-2", held === p.key && "opacity-50")}
              >
                <button
                  type="button"
                  aria-label={`${i === 0 ? "Main picture" : `Picture ${i + 1}`}${p.alt ? `: ${p.alt}` : ""}. Change`}
                  onClick={() => setEditing(p.key)}
                  className="checks block aspect-square w-full cursor-grab overflow-hidden rounded-lg border border-ad-line hover:border-ad-edge active:cursor-grabbing"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own photo route already makes the right size */}
                  <img src={photoUrl(p.url, i === 0 ? 384 : 256)} alt="" draggable={false} className={cn("size-full", p.kind === "photo" ? "object-cover" : "object-contain p-1")} />
                </button>
                {i === 0 ? <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-ad-bar/80 px-1.5 py-0.5 text-xs text-white">Main</span> : null}
              </li>
            ))}
            {pictures.length < MAX ? (
              <li>
                <UploadTile busy={busy} onFiles={upload} />
              </li>
            ) : null}
          </ul>
        ) : (
          <div className={cn("grid place-items-center gap-2 rounded-lg border border-dashed px-4 py-9 text-center", over ? "border-ad-link bg-ad-info/40" : "border-[#b5b5b5] bg-ad-fill/60")}>
            {busy ? <Spinner className="size-5 text-ad-sub" /> : <ImagePlus aria-hidden className="size-6 text-ad-sub" strokeWidth={1.5} />}
            <div className="flex flex-wrap justify-center gap-2">
              <UploadButton onFiles={upload} many busy={busy}>
                Upload pictures
              </UploadButton>
              <Button variant="quiet" onClick={() => setLibrary(true)}>
                Choose from library
              </Button>
            </div>
            <p className="max-w-sm text-ad-sub">Drop pictures here. Products cut out of their background (PNG) stand on the coloured ground of their category.</p>
          </div>
        )}
      </div>
      <p aria-live="polite" className={cn("text-ad-sub", busy && pictures.length > 0 && "mt-2")}>
        {busy ? uploadText(progress) : ""}
      </p>
      {error ? <p className="mt-2 text-ad-bad-ink">{error}</p> : null}

      <PictureLibrary
        open={library}
        many
        folder="products"
        onClose={() => setLibrary(false)}
        onChoose={(chosen) => {
          setLibrary(false);
          onChange((now) => [...now, ...chosen.filter((p) => !now.some((n) => n.url === p.url)).map(toDraft)].slice(0, MAX));
        }}
      />

      <Modal
        open={!!open}
        onClose={() => setEditing(null)}
        title={at === 0 ? "Main picture" : `Picture ${at + 1}`}
        size="lg"
        footer={
          <>
            <Button
              variant="quiet-critical"
              className="mr-auto"
              onClick={() => {
                onChange((now) => now.filter((p) => p.key !== editing));
                setEditing(null);
              }}
            >
              <Trash2 aria-hidden />
              Remove
            </Button>
            <Button variant="primary" onClick={() => setEditing(null)}>
              Done
            </Button>
          </>
        }
      >
        {open ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="checks grid aspect-square place-items-center overflow-hidden rounded-lg border border-ad-line">
              {/* eslint-disable-next-line @next/next/no-img-element -- our own photo route already makes the right size */}
              <img src={photoUrl(open.url, 828)} alt={open.alt || title} className="size-full object-contain" />
            </div>
            <div className="grid content-start gap-4">
              <TextField label="What the picture shows" hint="Read aloud to people who can't see it, and used by Google. The product name is used if you leave this empty." placeholder={title} value={open.alt} onChange={(alt) => change({ alt })} maxLength={240} />
              <ChoiceField
                label="Kind of picture"
                value={open.kind}
                onChange={(kind) => change({ kind })}
                options={[
                  { value: "cutout", label: "Product without background", hint: "Stands on the coloured ground of its category." },
                  { value: "photo", label: "Photo", hint: "Fills the whole frame." },
                ]}
              />
              {packs.length > 1 ? (
                <SelectField label="Shown for" value={open.pack} onChange={(pack) => change({ pack })} options={[{ value: "", label: "Every pack" }, ...packs.map((p) => ({ value: p.key, label: `Only ${p.label}` }))]} />
              ) : null}
              {pictures.length > 1 ? (
                <div>
                  <p className="mb-1">Place</p>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={at === 0} onClick={() => move(open.key, 0)}>
                      Make it the main picture
                    </Button>
                    <Button size="icon" aria-label="Move earlier" title="Move earlier" disabled={at === 0} onClick={() => move(open.key, at - 1)}>
                      <ArrowLeft aria-hidden />
                    </Button>
                    <Button size="icon" aria-label="Move later" title="Move later" disabled={at === pictures.length - 1} onClick={() => move(open.key, at + 1)}>
                      <ArrowRight aria-hidden />
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </Card>
  );
}

function UploadTile({ busy, onFiles }: { busy: boolean; onFiles: (files: File[]) => void }) {
  return (
    <UploadButton onFiles={onFiles} many busy={busy} variant="quiet" className="aspect-square w-full rounded-lg border border-dashed border-[#b5b5b5] bg-ad-fill/60">
      <ImagePlus aria-hidden className="!size-5 text-ad-sub" strokeWidth={1.6} />
      <span className="sr-only">Add pictures</span>
    </UploadButton>
  );
}
