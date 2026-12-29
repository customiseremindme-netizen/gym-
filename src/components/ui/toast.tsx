"use client";

import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type Toast = { id: number; text: string; tone: "plain" | "bad"; action?: { label: string; onClick: () => void } };
type Show = (text: string, options?: Pick<Partial<Toast>, "tone" | "action">) => void;

const ToastContext = createContext<Show>(() => {});

/** A short message at the bottom of the screen, for things that happened away from where the visitor is looking. */
export function useToast(): Show {
  return useContext(ToastContext);
}

const LOOKS = {
  shop: { box: "box shadow-pop", plain: "bg-ink text-on-ink", bad: "bg-danger text-white", place: "bottom-20 lg:bottom-6" },
  admin: { box: "rounded-xl shadow-ad-pop", plain: "bg-ad-bar text-white", bad: "bg-ad-danger text-white", place: "bottom-6" },
} as const;

export function ToastProvider({ children, look = "shop" }: { children: ReactNode; look?: keyof typeof LOOKS }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  const show = useCallback<Show>((text, options) => setToast({ id: ++count.current, text, tone: options?.tone ?? "plain", action: options?.action }), []);

  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    if (!toast) return el.matches(":popover-open") ? el.hidePopover() : undefined;
    // Shown again each time so it lies on top of a panel that opened after it.
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
    const timer = setTimeout(() => setToast(null), toast.action ? 7000 : 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={layer}
        popover="manual"
        role="status"
        aria-live="polite"
        className={`fixed inset-auto left-1/2 m-0 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 bg-transparent p-0 ${LOOKS[look].place}`}
      >
        {toast ? (
          <div key={toast.id} className={`flex animate-rise items-center gap-4 py-2 pl-4 pr-2 ${LOOKS[look].box} ${toast.tone === "bad" ? LOOKS[look].bad : LOOKS[look].plain}`}>
            <span className="py-1.5 font-medium">{toast.text}</span>
            {toast.action ? (
              <button
                type="button"
                className="control h-9 px-3 font-semibold underline underline-offset-4"
                onClick={() => {
                  toast.action!.onClick();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
            <button type="button" aria-label="Close message" className="control grid size-9 place-items-center" onClick={() => setToast(null)}>
              <X aria-hidden className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
