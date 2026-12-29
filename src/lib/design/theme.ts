import type { AllSettings } from "@/lib/settings/schema";

/** Turns the colours from Settings → Brand into CSS variables, with readable text on each of them. */

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** Dark or white text, whichever reads better on this colour. */
export function textOn(background: string, dark: string): string {
  return contrast(background, dark) >= contrast(background, "#FFFFFF") ? dark : "#FFFFFF";
}

const CORNERS: Record<AllSettings["theme"]["corners"], { box: string; control: string; chip: string }> = {
  square: { box: "4px", control: "3px", chip: "3px" },
  soft: { box: "12px", control: "8px", chip: "8px" },
  round: { box: "20px", control: "999px", chip: "999px" },
};

export function themeCss(theme: AllSettings["theme"]): string {
  const darkText = luminance(theme.ink) < 0.2 ? theme.ink : "#14241B";
  const corners = CORNERS[theme.corners];
  return `:root{${[
    `--color-ink:${theme.ink}`,
    `--color-on-ink:${textOn(theme.ink, "#14241B")}`,
    `--color-accent:${theme.accent}`,
    `--color-on-accent:${textOn(theme.accent, darkText)}`,
    `--color-leaf:${theme.leaf}`,
    `--color-on-leaf:${textOn(theme.leaf, darkText)}`,
    `--radius-box:${corners.box}`,
    `--radius-control:${corners.control}`,
    `--radius-chip:${corners.chip}`,
  ].join(";")}}`;
}
