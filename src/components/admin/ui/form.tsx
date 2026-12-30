"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useToast } from "@/components/ui/toast";
import { adopt } from "@/lib/admin/adopt";
import { ask } from "@/lib/ask";
import { Button } from "./button";
import { Modal } from "./modal";

type SaveAnswer<R> = { ok: boolean; message: string | null; errors?: Record<string, string>; data?: R };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * State of an editing page. As soon as something changes, the save bar (<SaveBar form={form} />)
 * covers the top bar with "Unsaved changes", like in other shop systems.
 *
 * When the page loads fresh data (after saving, or because of another action), the form takes
 * it over by itself and keeps what somebody is still typing.
 */
export function useAdminForm<T extends object, R = unknown>({
  initial,
  save,
  onSaved,
  isNew,
  together,
}: {
  initial: T;
  save: (values: T) => Promise<SaveAnswer<R>>;
  onSaved?: (data: R | undefined, values: T) => void;
  /** A new thing can be saved even before anything was typed. */
  isNew?: boolean;
  /** Fields that only make sense together: an unsaved change in one keeps all of them. */
  together?: (keyof T & string)[][];
}) {
  const router = useRouter();
  const toast = useToast();
  const [values, setValues] = useState<T>(initial);
  const [saved, setSaved] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, start] = useTransition();
  const [done, setDone] = useState(false);
  const [failures, setFailures] = useState(0);
  const dirty = !done && !same(values, saved);

  const loaded = JSON.stringify(initial);
  const [seen, setSeen] = useState(loaded);
  if (loaded !== seen) {
    setSeen(loaded);
    setValues(adopt(saved, initial, values, together));
    setSaved(initial);
  }

  // Nothing can be changed between "Save" and the moment the saved page is back.
  useEffect(() => {
    const main = saving ? document.querySelector("main") : null;
    if (!main) return;
    const focused = main.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    main.inert = true;
    return () => {
      main.inert = false;
      if (focused?.isConnected) focused.focus({ preventScroll: true });
    };
  }, [saving]);

  // After a refused save, go to the first field that needs correcting.
  useEffect(() => {
    if (!failures || saving) return;
    const first = document.querySelector<HTMLElement>("main [aria-invalid='true']");
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: "center" });
  }, [failures, saving]);

  const set = useCallback((patch: Partial<T> | ((now: T) => Partial<T>)) => {
    setValues((now) => ({ ...now, ...(typeof patch === "function" ? patch(now) : patch) }));
    const keys = typeof patch === "function" ? null : Object.keys(patch);
    // A corrected field no longer shows its old error.
    setErrors((now) => (Object.keys(now).length ? Object.fromEntries(Object.entries(now).filter(([k]) => keys && !keys.some((x) => k === x || k.startsWith(`${x}.`)))) : now));
  }, []);

  const field = <K extends keyof T & string>(name: K) => ({
    value: values[name],
    onChange: (value: T[K]) => set({ [name]: value } as unknown as Partial<T>),
    error: errors[name],
  });

  const submit = () =>
    start(async () => {
      const answer = (await ask(save(values))) as SaveAnswer<R>;
      if (!answer.ok) {
        // In one step with the end of "saving": by the time somebody sees what to correct, they can.
        start(() => {
          setErrors(answer.errors ?? {});
          setFailures((n) => n + 1);
        });
        toast(answer.message ?? "Could not save.", { tone: "bad" });
        return;
      }
      setErrors({});
      setFailures(0);
      setSaved(values);
      if (answer.message) toast(answer.message);
      if (onSaved) {
        if (isNew) setDone(true);
        onSaved(answer.data, values);
      }
      start(() => router.refresh());
    });

  const discard = () => {
    setValues(saved);
    setErrors({});
  };

  return { values, set, field, errors, dirty, saving, submit, discard, isNew: !!isNew };
}

export type AdminForm = Pick<ReturnType<typeof useAdminForm>, "dirty" | "saving" | "submit" | "discard" | "isNew">;

/** "Unsaved changes" with Discard and Save, laid over the top bar. Also stops accidental leaving. */
export function SaveBar({ form, label }: { form: AdminForm; label?: string }) {
  const { dirty, saving, submit, discard } = form;
  const router = useRouter();
  const [leaving, setLeaving] = useState<string | null>(null);
  const latest = useRef({ submit, dirty, saving });

  useEffect(() => {
    latest.current = { submit, dirty, saving };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (latest.current.dirty && !latest.current.saving) latest.current.submit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.hash)) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaving(url.pathname + url.search);
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  if (!dirty) return null;
  return (
    <>
      {createPortal(
        <div className="absolute inset-0 z-10 flex animate-pop items-center justify-center bg-ad-bar px-3" role="region" aria-label="Unsaved changes">
          <div className="flex w-full max-w-[40rem] items-center gap-2 rounded-xl bg-white/10 py-1.5 pl-3.5 pr-1.5 text-white">
            <span className="min-w-0 flex-1 truncate font-medium">{label ?? "Unsaved changes"}</span>
            <Button onClick={discard} disabled={saving} className="bg-white/15 text-white shadow-none hover:bg-white/25 active:bg-white/30 disabled:bg-white/10 disabled:text-white/50">
              Discard
            </Button>
            <Button onClick={submit} busy={saving}>
              Save
            </Button>
          </div>
        </div>,
        document.getElementById("admin-save-slot") ?? document.body,
      )}
      <Modal
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        title="Leave without saving?"
        footer={
          <>
            <Button onClick={() => setLeaving(null)}>Stay</Button>
            <Button
              variant="critical"
              onClick={() => {
                const to = leaving!;
                setLeaving(null);
                discard();
                router.push(to);
              }}
            >
              Leave page
            </Button>
          </>
        }
      >
        Your changes on this page will be lost.
      </Modal>
    </>
  );
}
