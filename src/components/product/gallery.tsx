"use client";

import { ArrowLeft, ArrowRight, Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ProductImage } from "@/lib/data/catalog";
import type { ToneName } from "@/lib/design/tones";
import { PHOTO_SHOWN } from "@/lib/photos/address";
import { cn } from "@/lib/utils";
import { Photo } from "@/components/ui/photo";
import { Pattern, toneVars } from "@/components/ui/plot";
import { ProductPicture } from "@/components/ui/product-picture";
import { Sheet } from "@/components/ui/sheet";

/** Product pictures: swipe on a phone, small pictures to pick from, and a large view. */
export function Gallery({ images, title, tone, pattern }: { images: ProductImage[]; title: string; tone: ToneName; pattern: string }) {
  const strip = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const [large, setLarge] = useState(false);
  const shown = Math.min(at, Math.max(0, images.length - 1));

  // Another pack can have its own pictures: start from the first again.
  const first = images[0]?.id;
  useEffect(() => {
    strip.current?.scrollTo({ left: 0 });
  }, [first]);

  const go = (n: number) => {
    const el = strip.current;
    if (el) el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
    setAt(n);
  };

  if (images.length === 0) {
    return (
      <div className="box relative isolate grid aspect-square place-items-center overflow-hidden bg-(--bg) lg:aspect-[5/5.2]" style={toneVars(tone)}>
        <Pattern tone={tone} name={pattern} className="-z-10" />
        <span className="display max-w-[80%] bg-(--bg) px-5 py-4 text-center text-4xl text-(--on)">{title}</span>
      </div>
    );
  }

  return (
    <div style={toneVars(tone)}>
      <div className="box relative isolate overflow-hidden bg-(--bg)">
        <Pattern tone={tone} name={pattern} className="-z-10" />
        <ul
          ref={strip}
          onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
          className="no-bar flex aspect-square snap-x snap-mandatory overflow-x-auto lg:aspect-[5/5.2]"
          aria-label={`Pictures of ${title}`}
        >
          {images.map((image, i) => (
            <li key={image.id} className="relative size-full shrink-0 snap-center">
              <button type="button" onClick={() => setLarge(true)} aria-label={`See picture ${i + 1} large`} className="block size-full cursor-zoom-in" tabIndex={i === shown ? 0 : -1}>
                <ProductPicture image={image} title={title} sizes={PHOTO_SHOWN.product} priority={i === 0} pad="p-[6%]" />
              </button>
            </li>
          ))}
        </ul>
        <span aria-hidden className="control pointer-events-none absolute bottom-3 right-3 grid size-10 place-items-center bg-white/90 text-ink">
          <Maximize2 className="size-4.5" />
        </span>
        {images.length > 1 ? (
          <p aria-hidden className="chip narrow pointer-events-none absolute bottom-3 left-3 bg-white/90 px-2.5 py-1 text-sm font-semibold tabular-nums text-ink lg:hidden">
            {shown + 1} of {images.length}
          </p>
        ) : null}
      </div>
      {images.length > 1 ? (
        <ul className="no-bar mt-2 hidden gap-2 overflow-x-auto lg:flex">
          {images.map((image, i) => (
            <li key={image.id}>
              <button
                type="button"
                onClick={() => go(i)}
                aria-label={`Picture ${i + 1}`}
                aria-current={i === shown ? "true" : undefined}
                className={cn("box block size-20 overflow-hidden border-2 bg-(--tint)", i === shown ? "border-ink" : "border-transparent hover:border-line-strong")}
              >
                <ProductPicture image={{ ...image, alt: "" }} title={title} sizes={PHOTO_SHOWN.thumb} pad="p-1" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <Sheet open={large} onClose={() => setLarge(false)} side="center" title={title} className="!max-w-4xl">
        <div className="relative grid place-items-center bg-(--tint)" style={toneVars(tone)}>
          <Photo src={images[shown]!.url} alt={images[shown]!.alt} sizes="100vw" className="max-h-[78dvh] w-full object-contain p-4" />
          {images.length > 1 ? (
            <>
              <button type="button" aria-label="Previous picture" onClick={() => go((shown - 1 + images.length) % images.length)} className="control absolute left-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center bg-white text-ink shadow-pop">
                <ArrowLeft aria-hidden className="size-5" />
              </button>
              <button type="button" aria-label="Next picture" onClick={() => go((shown + 1) % images.length)} className="control absolute right-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center bg-white text-ink shadow-pop">
                <ArrowRight aria-hidden className="size-5" />
              </button>
            </>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}
