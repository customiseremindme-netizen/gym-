"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { cn } from "@/lib/utils";

export type Device = "desktop" | "phone";
const WIDTH: Record<Device, number> = { desktop: 1360, phone: 390 };

/**
 * A page of the shop, shown at its real width and made smaller to fit. `still`
 * makes it a picture: nothing in it can be clicked.
 */
export function ShopFrame({ src, title, device, still, className, ref }: { src: string; title: string; device: Device; still?: boolean; className?: string; ref?: Ref<HTMLIFrameElement> }) {
  const box = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => entry && setSpace({ w: entry.contentRect.width, h: entry.contentRect.height }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // A wide space shows the page wider, never blown up.
  const width = device === "phone" ? WIDTH.phone : Math.max(WIDTH.desktop, space.w);
  const scale = space.w ? Math.min(1, space.w / width) : 0;
  return (
    <div ref={box} className={cn("relative overflow-hidden bg-white", className)}>
      {scale ? (
        <iframe
          ref={ref}
          src={src}
          title={title}
          loading={still ? "lazy" : undefined}
          inert={still}
          aria-hidden={still || undefined}
          tabIndex={still ? -1 : undefined}
          className={cn("absolute left-1/2 top-0 max-w-none border-0", still && "pointer-events-none")}
          style={{ width, height: space.h / scale, transform: `translateX(-50%) scale(${scale})`, transformOrigin: "top center" }}
        />
      ) : null}
    </div>
  );
}
