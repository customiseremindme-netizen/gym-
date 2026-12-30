"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { Button, type ButtonLook } from "./button";

/** Copies a text, and says so. */
export function useCopy() {
  const toast = useToast();
  const [done, setDone] = useState(false);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {
      toast("Your browser didn't allow copying. Please select the text and copy it.", { tone: "bad" });
    }
  };
  return { done, copy };
}

export function CopyButton({ text, label = "Copy", ...look }: ButtonLook & { text: string; label?: string }) {
  const { done, copy } = useCopy();
  return (
    <Button {...look} onClick={() => copy(text)}>
      {done ? <Check aria-hidden /> : <Copy aria-hidden />}
      {done ? "Copied" : label}
    </Button>
  );
}

/** A small copy sign beside a text like an email address. */
export function CopySign({ text, label, className }: { text: string; label: string; className?: string }) {
  const { done, copy } = useCopy();
  return (
    <button type="button" aria-label={done ? "Copied" : label} title={done ? "Copied" : label} onClick={() => copy(text)} className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-ad-sub hover:bg-black/5 hover:text-ad-text md:size-7", className)}>
      {done ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
    </button>
  );
}

/** A link shown in full, with a button to copy it. */
export function CopyLine({ text, label }: { text: string; label: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <input readOnly aria-label={label} value={text} onFocus={(e) => e.target.select()} className="ad-control h-10 w-full min-w-0 flex-1 rounded-lg border border-ad-line bg-ad-fill px-3 md:h-8" />
      <CopyButton text={text} />
    </div>
  );
}
