"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A small panel attached to its button. It uses the browser's own popover, so it
 * lies on top of everything, and closes with Escape or a click elsewhere.
 */
export function Popover({
  trigger,
  children,
  align = "end",
  className,
  onOpen,
}: {
  /** Draws the button; spread the given properties on it. */
  trigger: (props: { popoverTarget: string; "aria-haspopup": "true" }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  className?: string;
  onOpen?: () => void;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = () => {
    const el = document.getElementById(id);
    if (el?.matches(":popover-open")) el.hidePopover();
  };

  const place = () => {
    const el = panel.current;
    const at = document.querySelector(`[popovertarget="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    if (!el || !at) return;
    const below = window.innerHeight - at.bottom;
    const up = below < 260 && at.top > below;
    Object.assign(el.style, {
      top: up ? "auto" : `${at.bottom + 4}px`,
      bottom: up ? `${window.innerHeight - at.top + 4}px` : "auto",
      left: align === "start" ? `${Math.max(8, Math.min(at.left, window.innerWidth - 240))}px` : "auto",
      right: align === "end" ? `${Math.max(8, Math.min(document.documentElement.clientWidth - at.right, window.innerWidth - 240))}px` : "auto",
      maxHeight: `${(up ? at.top : below) - 16}px`,
    });
  };

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const onScroll = (e: Event) => {
      if (el.matches(":popover-open") && !(e.target instanceof Node && el.contains(e.target))) el.hidePopover();
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", onScroll, { capture: true });
  }, []);

  return (
    <>
      {trigger({ popoverTarget: id, "aria-haspopup": "true" })}
      <div
        ref={panel}
        id={id}
        popover="auto"
        onBeforeToggle={(e) => {
          if (e.newState !== "open") return;
          place();
          onOpen?.();
        }}
        className={cn("fixed inset-auto m-0 min-w-44 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl bg-white p-1.5 text-left font-normal text-ad-text shadow-ad-pop", className)}
      >
        {children(close)}
      </div>
    </>
  );
}
