"use client";

import { Check } from "lucide-react";
import { useId } from "react";
import { Icon } from "@/components/ui/icon";
import { Pattern, Plot, toneVars } from "@/components/ui/plot";
import { PATTERN_NAMES, PATTERNS, TONE_NAMES, TONES, type PatternName, type ToneName } from "@/lib/design/tones";
import { ICON_LABELS, ICON_NAMES, type IconName } from "@/lib/cms/sections";
import { cn } from "@/lib/utils";

/** The shop's colours to choose from, as small fields. */
export function ToneField({ label, hint, value, onChange }: { label: string; hint?: string; value: ToneName; onChange: (tone: ToneName) => void }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1">
        {label}: <span className="text-ad-sub">{TONES[value].label}</span>
      </legend>
      <div className="grid grid-cols-7 gap-1.5">
        {TONE_NAMES.map((tone) => (
          <label key={tone} title={TONES[tone].label} className="relative aspect-square cursor-pointer rounded-md has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ad-link" style={toneVars(tone)}>
            <input type="radio" name={name} value={tone} checked={value === tone} onChange={() => onChange(tone)} className="peer sr-only" />
            <span className="grid size-full place-items-center rounded-md bg-(--bg) text-(--on) ring-offset-2 peer-checked:ring-2 peer-checked:ring-ad-text">
              {value === tone ? <Check aria-hidden className="size-4" strokeWidth={2.5} /> : null}
            </span>
            <span className="sr-only">{TONES[tone].label}</span>
          </label>
        ))}
      </div>
      {hint ? <p className="mt-1.5 text-ad-sub">{hint}</p> : null}
    </fieldset>
  );
}

export function PatternField({ label, value, tone, onChange }: { label: string; value: PatternName; tone: ToneName; onChange: (pattern: PatternName) => void }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1">
        {label}: <span className="text-ad-sub">{PATTERNS[value]}</span>
      </legend>
      <div className="grid grid-cols-4 gap-1.5">
        {PATTERN_NAMES.map((pattern) => (
          <label key={pattern} title={PATTERNS[pattern]} className="relative aspect-[3/2] cursor-pointer rounded-md has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ad-link" style={toneVars(tone)}>
            <input type="radio" name={name} value={pattern} checked={value === pattern} onChange={() => onChange(pattern)} className="peer sr-only" />
            <span className="relative block size-full overflow-hidden rounded-md bg-(--bg) ring-offset-2 peer-checked:ring-2 peer-checked:ring-ad-text">
              <Pattern tone={tone} name={pattern} scale={0.8} />
            </span>
            <span className="sr-only">{PATTERNS[pattern]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function IconField({ label, value, onChange }: { label: string; value: IconName; onChange: (icon: IconName) => void }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1">
        {label}: <span className="text-ad-sub">{ICON_LABELS[value]}</span>
      </legend>
      <div className="grid grid-cols-7 gap-1">
        {ICON_NAMES.map((icon) => (
          <label key={icon} title={ICON_LABELS[icon]} className="relative grid aspect-square cursor-pointer place-items-center rounded-md border border-ad-line text-[#4a4a4a] hover:bg-ad-hover has-checked:border-ad-text has-checked:bg-ad-text has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ad-link">
            <input type="radio" name={name} value={icon} checked={value === icon} onChange={() => onChange(icon)} className="sr-only" />
            <Icon name={icon} className="size-4.5" />
            <span className="sr-only">{ICON_LABELS[icon]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** How a category or collection looks in the shop. */
export function LookPreview({ title, sub, tone, pattern, className }: { title: string; sub?: string; tone: ToneName; pattern: PatternName; className?: string }) {
  return (
    <Plot tone={tone} pattern={pattern} className={cn("flex aspect-[5/2] flex-col justify-end rounded-md p-3", className)}>
      <span className="display-md self-start bg-(--bg) px-1 font-sans text-2xl">{title || "Name"}</span>
      {sub ? <span className="mt-0.5 self-start bg-(--bg) px-1 font-sans text-sm">{sub}</span> : null}
    </Plot>
  );
}
