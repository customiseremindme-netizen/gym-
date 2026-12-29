import type { CSSProperties, ReactNode } from "react";
import { patternCss, patternOf, TONES, type ToneName } from "@/lib/design/tones";
import { cn } from "@/lib/utils";

/** The colours of a tone as CSS variables, for anything inside. */
export function toneVars(tone: ToneName): CSSProperties {
  const t = TONES[tone];
  return { "--bg": t.bg, "--line": t.line, "--on": t.ink, "--tint": t.tint, "--deep": t.deep } as CSSProperties;
}

/** The planting pattern, laid over the whole parent (which must be positioned). */
export function Pattern({ tone, name, scale = 1, className }: { tone: ToneName; name: string; scale?: number; className?: string }) {
  return <span aria-hidden className={cn("plot-pattern pointer-events-none absolute inset-0", className)} style={patternCss(patternOf(name), TONES[tone].line, scale)} />;
}

/** One field: a block in its crop colour with its planting pattern. */
export function Plot({ tone, pattern, scale, className, style, children, as: Tag = "div" }: { tone: ToneName; pattern: string; scale?: number; className?: string; style?: CSSProperties; children?: ReactNode; as?: "div" | "section" | "li" }) {
  return (
    <Tag className={cn("box relative isolate overflow-hidden bg-(--bg) text-(--on)", className)} style={{ ...toneVars(tone), ...style }}>
      <Pattern tone={tone} name={pattern} scale={scale} className="-z-10" />
      {children}
    </Tag>
  );
}
