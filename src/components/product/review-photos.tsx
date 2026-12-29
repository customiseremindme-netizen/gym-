"use client";

/* eslint-disable @next/next/no-img-element -- customers' own photos, already small (lib/reviews/media.ts) */
import { Play } from "lucide-react";
import { useState } from "react";
import type { PublicReview } from "@/lib/data/reviews";
import { Sheet } from "@/components/ui/sheet";

export function ReviewPhotos({ media, author }: { media: PublicReview["media"]; author: string }) {
  const [shown, setShown] = useState<PublicReview["media"][number] | null>(null);
  if (!media.length) return null;
  return (
    <>
      <ul className="mt-3 flex flex-wrap gap-2">
        {media.map((m, i) => (
          <li key={m.id}>
            <button type="button" onClick={() => setShown(m)} aria-label={m.kind === "video" ? `Play the video by ${author}` : `Photo ${i + 1} by ${author}, see it large`} className="box relative block size-20 overflow-hidden bg-wash">
              {m.kind === "image" ? <img src={m.url} alt="" loading="lazy" className="size-full object-cover" /> : <Play aria-hidden className="absolute inset-0 m-auto size-7 text-ink" />}
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!shown} onClose={() => setShown(null)} side="center" title={`From ${author}`} className="!max-w-3xl">
        {shown?.kind === "image" ? <img src={shown.url} alt={`Photo by ${author}`} className="max-h-[78dvh] w-full object-contain" /> : null}
        {shown?.kind === "video" ? <video src={shown.url} controls autoPlay className="max-h-[78dvh] w-full bg-black" /> : null}
      </Sheet>
    </>
  );
}
