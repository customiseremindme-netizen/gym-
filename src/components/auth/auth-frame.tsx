import type { ReactNode } from "react";
import { Plot } from "@/components/ui/plot";
import type { ToneName } from "@/lib/design/tones";

const FIELDS: [ToneName, string, string][] = [
  ["leaf", "rows", "col-span-3 row-span-3"],
  ["mustard", "dots", "col-span-3 row-span-2"],
  ["chilli", "furrow", "col-span-2 row-span-3"],
  ["dal", "terrace", "col-span-1 row-span-2"],
  ["tea", "orchard", "col-span-3 row-span-2"],
  ["groundnut", "comb", "col-span-1 row-span-1"],
];

/** Sign-in pages: the form, beside a few fields seen from above. */
export function AuthFrame({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) {
  return (
    <div className="wrap-site grid items-start gap-12 pt-8 lg:grid-cols-[minmax(0,27rem)_1fr] lg:gap-24 lg:pt-14">
      <div>
        <h1 className="display text-[2.6rem] sm:text-6xl">{title}</h1>
        {text ? <p className="mt-4 text-lg">{text}</p> : null}
        <div className="mt-8">{children}</div>
      </div>
      <div aria-hidden className="hidden h-[34rem] grid-cols-6 grid-rows-5 gap-2 lg:grid">
        {FIELDS.map(([tone, pattern, place]) => (
          <Plot key={tone} tone={tone} pattern={pattern} scale={1.4} className={place} />
        ))}
      </div>
    </div>
  );
}
