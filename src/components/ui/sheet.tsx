"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const SIDES = {
  right: "ml-auto h-dvh w-full max-w-md open:animate-sheet-right",
  left: "mr-auto h-dvh w-[88%] max-w-sm open:animate-sheet-left",
  bottom: "mt-auto max-h-[88dvh] w-full rounded-t-xl open:animate-sheet-up sm:m-auto sm:max-w-lg sm:rounded-xl sm:open:animate-pop",
  center: "m-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-lg rounded-xl open:animate-pop",
} as const;

/**
 * A panel over the page. Built on the browser's own <dialog>, which keeps the
 * keyboard inside, closes with Escape and hides the page behind from screen readers.
 */
export function Sheet({
  open,
  onClose,
  title,
  side = "right",
  children,
  footer,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  side?: keyof typeof SIDES;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        // Only our own Escape, not a file picker or dialog inside.
        if (e.target === ref.current) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cn("fixed inset-0 overflow-hidden bg-white p-0 shadow-pop", SIDES[side], className)}
    >
      {open ? (
        <div className={cn("flex flex-col", side === "right" || side === "left" ? "h-full" : "max-h-[inherit]")}>
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
            <h2 id={titleId} className="display-md text-2xl">
              {title}
            </h2>
            <button type="button" onClick={onClose} className="control -mr-2 grid size-11 place-items-center text-ink hover:bg-wash" aria-label="Close">
              <X aria-hidden className="size-6" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          {footer ? <div className="border-t border-line bg-white px-5 py-4">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
