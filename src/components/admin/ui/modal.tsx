"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const SIZES = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl", xl: "sm:max-w-5xl" } as const;

/** A dialog over the page: a sheet from below on phones, centred on larger screens. */
export function Modal({
  open,
  onClose,
  title,
  size = "sm",
  children,
  footer,
  flush,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  size?: keyof typeof SIZES;
  children: ReactNode;
  footer?: ReactNode;
  flush?: boolean;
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
      onClose={(e) => {
        if (e.target === ref.current) onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        "fixed inset-0 mt-auto max-h-[92dvh] w-full overflow-hidden rounded-t-2xl bg-white p-0 text-left font-normal shadow-ad-pop open:animate-sheet-up sm:m-auto sm:w-[calc(100%-2rem)] sm:rounded-2xl sm:open:animate-pop",
        SIZES[size],
      )}
    >
      {open ? (
        <div className="flex max-h-[92dvh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-ad-line bg-ad-fill py-2 pl-4 pr-2">
            <h2 id={titleId} className="min-w-0 truncate text-sm font-semibold">
              {title}
            </h2>
            <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-black/5 md:size-8">
              <X aria-hidden className="size-4.5" />
            </button>
          </div>
          <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", !flush && "p-4")}>{children}</div>
          {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ad-line px-4 py-3">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
