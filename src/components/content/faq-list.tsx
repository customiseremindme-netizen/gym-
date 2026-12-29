import { Plus } from "lucide-react";
import { Markdown } from "@/components/ui/markdown";

/** Questions that open one by one. Works without JavaScript. */
export function FaqList({ items }: { items: { id: string; question: string; answer: string }[] }) {
  return (
    <div className="border-t border-line">
      {items.map((f) => (
        <details key={f.id} className="group border-b border-line">
          <summary className="flex min-h-15 items-center justify-between gap-6 py-3.5 text-lg font-semibold text-ink hover:text-leaf">
            {f.question}
            <Plus aria-hidden className="size-5 shrink-0 transition-transform duration-200 group-open:rotate-45" />
          </summary>
          <Markdown text={f.answer} className="max-w-prose pb-6" />
        </details>
      ))}
    </div>
  );
}
