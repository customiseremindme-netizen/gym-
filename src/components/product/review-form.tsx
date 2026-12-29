"use client";

/* eslint-disable @next/next/no-img-element -- previews of the customer's own, not-yet-saved uploads */
import { ImagePlus, LoaderCircle, Star, Video, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { submitReviewAction } from "@/app/actions/engagement";
import { useForm } from "@/lib/use-form";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SpamTrap, Textarea } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { SubmitButton } from "@/components/ui/submit-button";

type Upload = { key: number; name: string; kind: "image" | "video"; state: "sending" | "ready" | "failed"; id?: string; preview?: string; error?: string };
const MAX_PHOTOS = 5;
const VIDEO_BYTES = 25 * 1024 * 1024;

/** Makes big phone photos smaller before they are sent (the shop checks and converts them again). */
async function shrink(file: File): Promise<File> {
  if (file.size < 2 * 1024 * 1024 || !("createImageBitmap" in window)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

function Media({ uploads, setUploads, photosAllowed, videoAllowed }: { uploads: Upload[]; setUploads: (change: (u: Upload[]) => Upload[]) => void; photosAllowed: boolean; videoAllowed: boolean }) {
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const next = useRef(0);
  const count = (kind: Upload["kind"]) => uploads.filter((u) => u.kind === kind && u.state !== "failed").length;

  const send = async (file: File, kind: Upload["kind"]) => {
    const key = ++next.current;
    if (kind === "video" && file.size > VIDEO_BYTES) return setUploads((u) => [...u, { key, name: file.name, kind, state: "failed", error: "Videos can be up to 25 MB" }]);
    setUploads((u) => [...u, { key, name: file.name, kind, state: "sending", preview: kind === "image" ? URL.createObjectURL(file) : undefined }]);
    try {
      const body = new FormData();
      body.set("file", kind === "image" ? await shrink(file) : file);
      const res = await fetch("/api/reviews/media", { method: "POST", body });
      const answer = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !answer.id) throw new Error(answer.error || "That didn't upload. Please try again.");
      setUploads((u) => u.map((x) => (x.key === key ? { ...x, state: "ready", id: answer.id } : x)));
    } catch (e) {
      setUploads((u) => u.map((x) => (x.key === key ? { ...x, state: "failed", error: (e as Error).message } : x)));
    }
  };

  if (!photosAllowed && !videoAllowed) return null;
  return (
    <div>
      <p className="mb-1.5 text-[0.95rem] font-semibold text-ink">
        Photos{videoAllowed ? " or a video" : ""} <span className="font-normal text-muted">(optional)</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {photosAllowed ? (
          <>
            <input
              ref={photoInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif"
              multiple
              tabIndex={-1}
              className="sr-only"
              aria-label="Choose photos"
              onChange={(e) => {
                for (const f of [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - count("image"))) void send(f, "image");
                e.target.value = "";
              }}
            />
            <Button variant="quiet" size="sm" className="h-11" disabled={count("image") >= MAX_PHOTOS} onClick={() => photoInput.current?.click()}>
              <ImagePlus aria-hidden className="size-5" /> Add photos
            </Button>
          </>
        ) : null}
        {videoAllowed ? (
          <>
            <input
              ref={videoInput}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              tabIndex={-1}
              className="sr-only"
              aria-label="Choose a video"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void send(f, "video");
                e.target.value = "";
              }}
            />
            <Button variant="quiet" size="sm" className="h-11" disabled={count("video") >= 1} onClick={() => videoInput.current?.click()}>
              <Video aria-hidden className="size-5" /> Add a video
            </Button>
          </>
        ) : null}
      </div>
      {uploads.length ? (
        <ul className="mt-3 flex flex-wrap gap-3" aria-label="Your uploads">
          {uploads.map((u) => (
            <li key={u.key} className="w-20">
              <div className={cn("box relative grid size-20 place-items-center overflow-hidden border bg-wash", u.state === "failed" ? "border-danger" : "border-line")}>
                {u.preview ? <img src={u.preview} alt="" className="size-full object-cover" /> : <Video aria-hidden className="size-6" />}
                {u.state === "sending" ? (
                  <span className="absolute inset-0 grid place-items-center bg-white/70">
                    <LoaderCircle aria-label="Uploading" className="size-5 animate-spin" />
                  </span>
                ) : null}
                <button type="button" aria-label={`Remove ${u.name}`} onClick={() => setUploads((list) => list.filter((x) => x.key !== u.key))} className="absolute right-0 top-0 grid size-7 place-items-center bg-ink text-on-ink">
                  <X aria-hidden className="size-4" />
                </button>
              </div>
              {u.error ? <p className="mt-1 text-xs font-medium text-danger">{u.error}</p> : null}
              {u.id ? <input type="hidden" name="media_id" value={u.id} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Writing a review, in a panel. Opens by itself from the "how was it?" link (#write-review). */
export function ReviewForm({ productId, productTitle, name, photosAllowed, videoAllowed }: { productId: string; productTitle: string; name: string; photosAllowed: boolean; videoAllowed: boolean }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [over, setOver] = useState(0);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const { answer, typed, action, pending } = useForm(submitReviewAction);
  const sending = uploads.some((u) => u.state === "sending");
  const errors = answer?.errors ?? {};

  useEffect(() => {
    const look = () => {
      if (location.hash === "#write-review") setOpen(true);
    };
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, []);

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Write a review
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`How was the ${productTitle}?`}>
        {answer?.ok ? (
          <div className="p-5">
            <FormMessage answer={answer} />
          </div>
        ) : (
          <form action={action} className="relative space-y-5 p-5">
            <SpamTrap />
            <input type="hidden" name="product_id" value={productId} />
            <fieldset>
              <legend className="mb-1.5 text-[0.95rem] font-semibold text-ink">Your rating</legend>
              <div className="flex" onPointerLeave={() => setOver(0)}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} onPointerEnter={() => setOver(n)} className="cursor-pointer p-1 has-focus-visible:outline-3 has-focus-visible:outline-info">
                    <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
                    <Star aria-hidden className={cn("size-9", n <= (over || rating) ? "fill-[#d98b00] text-[#d98b00]" : "text-line-strong")} strokeWidth={1.3} />
                    <span className="sr-only">{n === 1 ? "1 star" : `${n} stars`}</span>
                  </label>
                ))}
              </div>
              {errors.rating ? <p className="mt-1 text-sm font-medium text-danger">{errors.rating}</p> : null}
            </fieldset>
            <Field label="What should others know?" name="body" id="review-body" error={errors.body} hint="Taste, freshness, packing, how you used it.">
              {(c) => <Textarea {...c} rows={5} maxLength={2000} required defaultValue={typed.body} />}
            </Field>
            <Field label="Headline" name="title" id="review-title" error={errors.title} optional>
              {(c) => <Input {...c} maxLength={120} defaultValue={typed.title} />}
            </Field>
            <Field label="Your name, as others will see it" name="author_name" id="review-name" error={errors.author_name}>
              {(c) => <Input {...c} maxLength={60} required autoComplete="name" defaultValue={typed.author_name ?? name} />}
            </Field>
            <Media uploads={uploads} setUploads={setUploads} photosAllowed={photosAllowed} videoAllowed={videoAllowed} />
            <FormMessage answer={answer} />
            <SubmitButton pending={pending} disabled={sending} size="lg" className="w-full">
              {sending ? "Uploading…" : "Send review"}
            </SubmitButton>
            <p className="text-sm text-muted">We read every review before it appears. We never change what you wrote.</p>
          </form>
        )}
      </Sheet>
    </>
  );
}
