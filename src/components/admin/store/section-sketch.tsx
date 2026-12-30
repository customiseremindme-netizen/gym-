import type { SectionType } from "@/lib/cms/sections";

const PALE = "#e3e8e2";
const GREY = "#b3bdb5";
const INK = "#14241b";
const SUN = "#ffc52e";
const LEAF = "#1f6b3a";
const CHILLI = "#b93a26";
const INDIGO = "#33417e";
const PADDY = "#7f9f4f";

type Shape = [x: number, y: number, w: number, h: number, colour: string, round?: number];
const row = (n: number, draw: (i: number) => Shape[]): Shape[] => Array.from({ length: n }, (_, i) => draw(i)).flat();
const card = (x: number, y: number, w: number, h: number): Shape[] => [
  [x, y, w, h, PALE],
  [x, y + h + 2, w * 0.8, 2.5, GREY],
];

/** What a section looks like, in a few shapes. Drawn on 88 × 56. */
const SKETCHES: Record<SectionType, Shape[]> = {
  field_hero: [
    [2, 3, 36, 36, INK],
    [6, 12, 24, 4, "#fff"],
    [6, 18, 18, 4, "#fff"],
    [6, 28, 14, 5, SUN],
    [40, 3, 20, 23, LEAF],
    [62, 3, 24, 11, SUN],
    [62, 16, 24, 10, CHILLI],
    [40, 28, 12, 11, INDIGO],
    [54, 28, 32, 11, PADDY],
    ...row(4, (i) => [[2 + i * 21.3, 41, 20, 12, [PADDY, GREY, SUN, LEAF][i]!]]),
  ],
  product_rail: [[3, 6, 30, 5, INK], [72, 7, 13, 3, GREY], ...row(4, (i) => card(3 + i * 21, 17, 19, 23)), ...row(4, (i) => [[3 + i * 21, 46, 9, 3, INK]])],
  category_shelves: [[3, 4, 34, 5, INK], ...row(5, (i) => [[3 + i * 16.6, 13, 15, 5, i ? PALE : LEAF, 1]]), ...row(4, (i) => card(3 + i * 21, 22, 19, 10)), ...row(4, (i) => card(3 + i * 21, 39, 19, 10))],
  promo_tiles: row(3, (i) => [
    [3 + i * 28, 6, 26, 44, [CHILLI, INDIGO, LEAF][i]!],
    [6 + i * 28, 11, 18, 4, "#fff"],
    [6 + i * 28, 17, 12, 4, "#fff"],
    [9 + i * 28, 31, 14, 16, "#ffffff66", 2],
  ]),
  how_we_check: [
    [3, 6, 36, 44, PALE],
    [9, 28, 10, 18, GREY, 2],
    [22, 22, 10, 24, GREY, 2],
    [45, 8, 32, 5, INK],
    ...row(4, (i): Shape[] => [
      [45, 20 + i * 8, 10, 3, INK],
      [58, 20 + i * 8, 27, 3, GREY],
      [45, 25 + i * 8, 40, 0.7, GREY],
    ]),
  ],
  needs: [
    [3, 5, 28, 5, INK],
    ...row(6, (i): Shape[] => [
      [3 + (i % 3) * 28, 15 + Math.floor(i / 3) * 19, 26, 17, [PADDY, LEAF, SUN, GREY, CHILLI, INDIGO][i]!],
      [6 + (i % 3) * 28, 25 + Math.floor(i / 3) * 19, 14, 3, i === 2 || i === 3 ? INK : "#fff"],
    ]),
  ],
  recipe_rail: [[3, 6, 30, 5, INK], ...row(3, (i) => card(3 + i * 28, 16, 26, 26)), ...row(3, (i) => [[8 + i * 28, 21, 16, 16, [CHILLI, SUN, PADDY][i]!, 8]])],
  story_split: [
    [3, 10, 30, 5, INK],
    ...row(4, (i) => [[3, 20 + i * 5.5, i === 3 ? 22 : 36, 2.5, GREY]]),
    [3, 44, 15, 6, INK],
    [47, 6, 38, 44, PALE],
    [47, 34, 38, 16, PADDY],
    [70, 12, 8, 8, SUN, 4],
  ],
  service_points: row(4, (i) => [
    [3 + i * 21.3, 18, 6, 6, LEAF, 3],
    [3 + i * 21.3, 28, 16, 3.5, INK],
    [3 + i * 21.3, 34, 18, 2.5, GREY],
    [3 + i * 21.3, 38.5, 12, 2.5, GREY],
  ]),
  reviews: [
    [3, 6, 32, 5, INK],
    ...row(3, (i): Shape[] => [
      [3 + i * 28, 16, 26, 34, PALE],
      ...row(4, (n) => [[6 + i * 28 + n * 4.5, 20, 3.4, 3.4, "#d79a00", 1.7]]),
      ...row(3, (n) => [[6 + i * 28, 28 + n * 5, n === 2 ? 12 : 20, 2.5, GREY]]),
    ]),
  ],
  faq: [
    [3, 10, 24, 5, INK],
    [3, 20, 18, 3, GREY],
    ...row(4, (i): Shape[] => [
      [36, 10 + i * 10, 34, 3, INK],
      [82, 10 + i * 10, 3, 3, GREY],
      [36, 16.5 + i * 10, 49, 0.7, GREY],
    ]),
  ],
  newsletter: [
    [3, 8, 82, 40, SUN],
    [9, 14, 70, 28, "#fff"],
    [14, 20, 24, 5, INK],
    [14, 29, 18, 3, GREY],
    [44, 24, 20, 8, PALE],
    [65, 24, 10, 8, INK],
  ],
  rich_text: [[3, 8, 30, 5, INK], ...row(6, (i) => [[3, 19 + i * 5.5, i === 5 ? 30 : 58, 2.5, GREY]])],
};

export function SectionSketch({ type, className }: { type: SectionType; className?: string }) {
  return (
    <svg viewBox="0 0 88 56" aria-hidden className={className}>
      <rect width="88" height="56" fill="#fff" />
      {SKETCHES[type].map(([x, y, w, h, colour, round], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx={round ?? 0.6} fill={colour} />
      ))}
    </svg>
  );
}
