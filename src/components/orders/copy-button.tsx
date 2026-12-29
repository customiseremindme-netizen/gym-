"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyButton({ value, label, ...look }: { value: string; label: string } & Pick<React.ComponentProps<typeof Button>, "size" | "variant" | "className">) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline"
      {...look}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        } catch {
          // Clipboard not allowed: the text is on the page, so it can be copied by hand.
        }
      }}
    >
      {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </Button>
  );
}
