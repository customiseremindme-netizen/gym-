"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import type { FromPreview, ToPreview } from "@/lib/cms/preview-talk";

const LOOK = `
[data-section]{position:relative;cursor:pointer}
[data-section]:hover,[data-chosen]{outline:2px solid #005bd3;outline-offset:-2px}
[data-section]::after{content:attr(data-name);position:absolute;left:0;top:0;z-index:35;padding:.4rem .6rem;background:#005bd3;color:#fff;font:600 .8rem/1 var(--font-inter,system-ui);opacity:0;pointer-events:none}
[data-section]:hover::after,[data-chosen]::after{opacity:1}
[data-section]:empty{display:grid!important;place-items:center;min-height:7rem;border:2px dashed #b9c2bb;background:#f6f8f5}
[data-section]:empty::before{content:attr(data-note);padding:1.5rem 1rem;color:#5c6a61;text-align:center}
`;

const sectionAt = (key: string) => document.querySelector<HTMLElement>(`[data-section="${CSS.escape(key)}"]`);

/**
 * Lives in the shop page inside the homepage editor. Clicks choose a section
 * instead of following links, and the page draws itself again after every change.
 */
export function PreviewBridge() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const wasBusy = useRef(false);

  useEffect(() => {
    if (window.parent === window) return;
    const tell = (message: FromPreview) => window.parent.postMessage(message, window.location.origin);
    const show = (key: string | null) => {
      document.querySelectorAll("[data-chosen]").forEach((el) => el.removeAttribute("data-chosen"));
      const el = key ? sectionAt(key) : null;
      if (!el) return;
      el.setAttribute("data-chosen", "");
      const at = el.getBoundingClientRect();
      const visible = Math.min(at.bottom, window.innerHeight) - Math.max(at.top, 0);
      // Stay put when most of it can be seen already.
      if (visible < Math.min(at.height, window.innerHeight) * 0.6) el.scrollIntoView({ block: at.height > window.innerHeight * 0.7 ? "start" : "center", behavior: "smooth" });
    };
    const hear = (e: MessageEvent<ToPreview>) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      if (e.data.do === "refresh") start(() => router.refresh());
      if (e.data.do === "show") show(e.data.key);
    };
    const click = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const el = e.target as Element;
      const section = el.closest<HTMLElement>("[data-section]");
      if (section) tell({ did: "pick", key: section.dataset.section! });
      else if (el.closest("footer")) tell({ did: "around", part: "footer" });
      else if (el.closest("header, [role=region]")) tell({ did: "around", part: "menu" });
    };
    const stop = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("message", hear);
    window.addEventListener("click", click, true);
    window.addEventListener("submit", stop, true);
    tell({ did: "open" });
    return () => {
      window.removeEventListener("message", hear);
      window.removeEventListener("click", click, true);
      window.removeEventListener("submit", stop, true);
    };
  }, [router]);

  useEffect(() => {
    if (wasBusy.current && !busy && window.parent !== window) window.parent.postMessage({ did: "refresh" } satisfies FromPreview, window.location.origin);
    wasBusy.current = busy;
  }, [busy]);

  return <style>{LOOK}</style>;
}
