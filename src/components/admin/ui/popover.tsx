"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const buttonOf = (id: string) => document.querySelector(`[popovertarget="${CSS.escape(id)}"]`);

/** Puts the panel under its button, or above it where there is more room. */
function place(el: HTMLElement, at: DOMRect, align: "start" | "end") {
  const below = window.innerHeight - at.bottom;
  const up = below < 260 && at.top > below;
  Object.assign(el.style, {
    top: up ? "auto" : `${at.bottom + 4}px`,
    bottom: up ? `${window.innerHeight - at.top + 4}px` : "auto",
    left: align === "start" ? `${Math.max(8, Math.min(at.left, window.innerWidth - 240))}px` : "auto",
    right: align === "end" ? `${Math.max(8, Math.min(document.documentElement.clientWidth - at.right, window.innerWidth - 240))}px` : "auto",
    maxHeight: `${(up ? at.top : below) - 16}px`,
  });
}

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

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    // Stays with its button while the page scrolls, and closes once the button is out of sight.
    const follow = (e: Event) => {
      if (!el.matches(":popover-open") || (e.target instanceof Node && el.contains(e.target) && e.target !== document)) return;
      const at = buttonOf(id)?.getBoundingClientRect();
      if (at && at.bottom > 0 && at.top < window.innerHeight) place(el, at, align);
      else el.hidePopover();
    };
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
    };
  }, [id, align]);

  return (
    <>
      {trigger({ popoverTarget: id, "aria-haspopup": "true" })}
      <div
        ref={panel}
        id={id}
        popover="auto"
        onBeforeToggle={(e) => {
          if (e.newState !== "open") return;
          const at = buttonOf(id)?.getBoundingClientRect();
          if (at) place(e.currentTarget, at, align);
          onOpen?.();
        }}
        className={cn("fixed inset-auto m-0 min-w-44 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl bg-white p-1.5 text-left font-normal text-ad-text shadow-ad-pop", className)}
      >
        {children(close)}
      </div>
    </>
  );
}
