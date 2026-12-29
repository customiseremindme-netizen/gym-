/**
 * The store's colour system: every department is a field seen from above,
 * with its own crop colour and its own planting pattern.
 *
 * bg    the field itself (big blocks of colour)
 * line  the planting pattern drawn on it
 * ink   text on the field            (always 4.5:1 or better on bg)
 * tint  a pale wash of the field, behind product photos
 * deep  the field's dark shade, for text on white or on the tint
 *
 * Plain module without imports: used by the site, the admin and the scripts
 * that draw the demo product labels.
 */
export type ToneName =
  | "leaf" | "paddy" | "dal" | "chilli" | "mustard" | "honey" | "groundnut"
  | "papaya" | "tea" | "lotus" | "indigo" | "milk" | "soil" | "jamun";

export type Tone = { label: string; bg: string; line: string; ink: string; tint: string; deep: string };

export const TONES: Record<ToneName, Tone> = {
  leaf: { label: "Leaf green", bg: "#8ABB42", line: "#76A730", ink: "#14240A", tint: "#EFF6E2", deep: "#3A5C12" },
  paddy: { label: "Ripe paddy", bg: "#E6CB7A", line: "#D5B65B", ink: "#33270A", tint: "#FAF4E1", deep: "#6A5110" },
  dal: { label: "Dal orange", bg: "#EFA83A", line: "#DD9423", ink: "#331F02", tint: "#FDF1DD", deep: "#794906" },
  chilli: { label: "Dried chilli", bg: "#CF3A28", line: "#B52C1B", ink: "#FFF7F3", tint: "#FBE9E5", deep: "#8F2012" },
  mustard: { label: "Mustard flower", bg: "#F7C92F", line: "#E5B414", ink: "#332800", tint: "#FDF6D9", deep: "#6B5400" },
  honey: { label: "Dark honey", bg: "#D07E22", line: "#B96A12", ink: "#241100", tint: "#FBEEDC", deep: "#7A4204" },
  groundnut: { label: "Groundnut", bg: "#DDB088", line: "#CB9A6F", ink: "#36200C", tint: "#F9F0E6", deep: "#74451C" },
  papaya: { label: "Papaya", bg: "#F28D55", line: "#DF773C", ink: "#341202", tint: "#FEEEE4", deep: "#8F3E0E" },
  tea: { label: "Tea garden", bg: "#2D6A4E", line: "#225840", ink: "#F1FAF4", tint: "#E5F1EB", deep: "#1F513A" },
  lotus: { label: "Lotus pink", bg: "#F0A3B4", line: "#E28CA0", ink: "#470D22", tint: "#FDEEF2", deep: "#96264A" },
  indigo: { label: "Indigo", bg: "#3E5BA9", line: "#324B92", ink: "#F3F6FF", tint: "#E8EDF8", deep: "#2D458A" },
  milk: { label: "Milk blue", bg: "#BCDDEA", line: "#A0CADC", ink: "#0C2F3E", tint: "#EDF6FA", deep: "#1C5870" },
  soil: { label: "Red soil", bg: "#7B4B31", line: "#673B24", ink: "#FFF6EE", tint: "#F4EAE4", deep: "#643922" },
  jamun: { label: "Jamun", bg: "#5E3B76", line: "#4E2F64", ink: "#F9F3FF", tint: "#F0EAF5", deep: "#512F69" },
};

export const TONE_NAMES = Object.keys(TONES) as ToneName[];

export function isTone(value: unknown): value is ToneName {
  return typeof value === "string" && Object.hasOwn(TONES, value);
}

export function toneOf(value: string | null | undefined): ToneName {
  return isTone(value) ? value : "leaf";
}

export type PatternName = "rows" | "paddy" | "dots" | "furrow" | "terrace" | "comb" | "orchard";

export const PATTERNS: Record<PatternName, string> = {
  rows: "Ploughed rows",
  paddy: "Paddy seedlings",
  dots: "Sown seed",
  furrow: "Furrows",
  terrace: "Terraces",
  comb: "Honeycomb",
  orchard: "Orchard",
};

export const PATTERN_NAMES = Object.keys(PATTERNS) as PatternName[];

/** A look for something without a picture: always the same one for the same name. */
export function lookFor(name: string): { tone: ToneName; pattern: PatternName } {
  let n = 7;
  for (const letter of name) n = (n * 31 + letter.charCodeAt(0)) % 9973;
  return { tone: TONE_NAMES[n % TONE_NAMES.length]!, pattern: PATTERN_NAMES[n % PATTERN_NAMES.length]! };
}

export function patternOf(value: string | null | undefined): PatternName {
  return typeof value === "string" && Object.hasOwn(PATTERNS, value) ? (value as PatternName) : "rows";
}

/** One repeating tile of a planting pattern: { w, h, body } in SVG units. */
export function patternTile(name: PatternName, color: string): { w: number; h: number; body: string } {
  switch (name) {
    case "rows":
      return { w: 14, h: 14, body: `<path d="M-3.5 3.5 3.5-3.5M0 14 14 0M10.5 17.5l7-7" stroke="${color}" stroke-width="3"/>` };
    case "paddy":
      return {
        w: 26,
        h: 26,
        body: `<g stroke="${color}" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M6 11V4M6 11 3 6.4M6 11l3-4.6M19 24v-7M19 24l-3-4.6M19 24l3-4.6"/></g>`,
      };
    case "dots":
      return { w: 20, h: 20, body: `<g fill="${color}"><ellipse cx="5" cy="5" rx="2.6" ry="1.9" transform="rotate(-24 5 5)"/><ellipse cx="15" cy="15" rx="2.6" ry="1.9" transform="rotate(-24 15 15)"/></g>` };
    case "furrow":
      return { w: 60, h: 13, body: `<path d="M-30 6.5Q-15 .9 0 6.5T30 6.5T60 6.5T90 6.5" stroke="${color}" stroke-width="2.6" fill="none"/>` };
    case "terrace":
      return {
        w: 160,
        h: 96,
        body: `<g stroke="${color}" stroke-width="2.4" fill="none">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
          .map((i) => {
            const y = -12 + i * 12;
            const a = [7, 9, 12, 10, 6, 3, 5, 8, 7, 9][i]!;
            const b = [4, 7, 10, 12, 9, 5, 3, 4, 4, 7][i]!;
            // Leaves and enters at the same slope, so the lines run on from tile to tile.
            return `<path d="M0 ${y}C28 ${y - b} 45 ${y - a} 72 ${y}S132 ${y + b} 160 ${y}"/>`;
          })
          .join("")}</g>`,
      };
    case "comb":
      return {
        w: 28,
        h: 48.5,
        body: `<g stroke="${color}" stroke-width="2.2" fill="none"><path d="M14 0v8.08M14 8.08 0 16.17v16.16l14 8.09 14-8.09V16.17zM14 40.42v8.08"/></g>`,
      };
    case "orchard":
      return { w: 34, h: 34, body: `<g fill="${color}"><circle cx="8.5" cy="8.5" r="5"/><circle cx="25.5" cy="25.5" r="5"/></g>` };
  }
}

/** The pattern as a CSS background: url("data:image/svg+xml,…") and its tile size. */
export function patternCss(name: PatternName, color: string, scale = 1): { backgroundImage: string; backgroundSize: string } {
  const { w, h, body } = patternTile(name, color);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  return { backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, backgroundSize: `${w * scale}px ${h * scale}px` };
}
