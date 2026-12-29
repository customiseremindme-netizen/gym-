"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A row that scrolls sideways: by finger, by trackpad, or with the two arrows. */
export function Rail({ label, heading, aside, children, className }: { label: string; heading?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  const list = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  const look = useCallback(() => {
    const el = list.current;
    if (el) setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  }, []);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const watch = new ResizeObserver(look);
    watch.observe(el);
    el.addEventListener("scroll", look, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", look);
    };
  }, [look]);

  const move = (way: 1 | -1) => list.current?.scrollBy({ left: way * list.current.clientWidth * 0.85, behavior: "smooth" });
  const arrow = "control grid size-11 place-items-center border border-line-strong bg-white text-ink hover:border-ink hover:bg-wash disabled:border-line disabled:text-line-strong disabled:opacity-60";
  return (
    <div className={className}>
      <div className="mb-5 flex items-end justify-between gap-6">
        <div className="min-w-0">{heading}</div>
        <div className="flex shrink-0 items-center gap-2">
          {aside}
          {edge.start && edge.end ? null : (
            <div className="ml-3 hidden gap-2 lg:flex">
              <button type="button" className={arrow} disabled={edge.start} onClick={() => move(-1)} aria-label={`${label}: back`}>
                <ArrowLeft aria-hidden className="size-5" />
              </button>
              <button type="button" className={arrow} disabled={edge.end} onClick={() => move(1)} aria-label={`${label}: more`}>
                <ArrowRight aria-hidden className="size-5" />
              </button>
            </div>
          )}
        </div>
      </div>
      <ul ref={list} aria-label={label} tabIndex={edge.start && edge.end ? undefined : 0} className={cn("no-bar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6 xl:-mx-8 xl:scroll-px-8 xl:px-8")}>
        {children}
      </ul>
    </div>
  );
}
