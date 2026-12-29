/**
 * Draws the front artwork of every demo pack as PNG (browser → screenshot).
 * Usage: node scripts/demo-art/labels.mjs <output folder>
 * The labels carry no brand: once the store has a name, put it in BRAND below and
 * run labels.mjs, then render_packs.py again.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { TONES, patternCss } from "../../src/lib/design/tones.ts";
import { PANTRY_PRODUCTS } from "../../src/lib/db/data/catalogue-pantry.ts";
import { MORE_PRODUCTS } from "../../src/lib/db/data/catalogue-more.ts";
import { DEMO_CATEGORIES } from "../../src/lib/db/data/catalogue-categories.ts";
import { PACKS } from "./packs.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BRAND = "";
const out = process.argv[2];
const only = process.argv[3]?.split(",");
mkdirSync(out, { recursive: true });

const root = path.resolve(import.meta.dirname, "../..");
const font = (f) => `data:font/woff2;base64,${readFileSync(path.join(root, "src/fonts", f)).toString("base64")}`;

/** Front artwork size per container (px). Wrap-around labels keep the design in the middle third. */
const SIZE = {
  pouch: [1000, 1400],
  jar: [2400, 640],
  bottle: [1800, 900],
  vial: [1500, 860],
  pump: [1700, 1000],
  jug: [1150, 1000],
  tub: [2400, 520],
  tin: [2200, 1150],
  carton: [1000, 1350],
  soap: [1300, 860],
};

const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
};
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

const isLatin = (s) => /^[\u0000-\u024f]+$/.test(s);

function design(product, pack, tone, pattern) {
  const [W, H] = SIZE[pack.type];
  const wrap = W / H > 1.6 && pack.type !== "soap";
  const flat = pack.type === "jug";
  // The visible front of a wrap-around label.
  const front = wrap ? Math.round(Math.min(W * 0.42, H * 1.5)) : flat ? Math.round(W * 0.84) : W;
  const local = (product.aka ?? []).filter((a) => !isLatin(a)).slice(0, 1).concat((product.aka ?? []).filter(isLatin).slice(0, 2));
  const weight = product.variants[0].t.replace(/\(.*\)/, "").trim();
  const accentDark = lum(pack.accent) < 0.32;
  const seed = [...product.slug].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const s = (wrap ? Math.min(front, H * 1.02) : front) / 1000;
  const tall = !wrap && !flat && pack.type !== "soap";
  const patternOn = (name, color, scale, angle = 0) => {
    const css = patternCss(name, color, scale);
    return `<i style="background-image:${css.backgroundImage.replace(/"/g, "&quot;")};background-size:${css.backgroundSize};transform:rotate(${angle}deg)"></i>`;
  };
  const plots = [
    { bg: tone.bg, html: patternOn(pattern, tone.line, 3.4 * s, 0) },
    { bg: pack.accent, html: patternOn("dots", accentDark ? mix(pack.accent, "#ffffff", 0.24) : mix(pack.accent, "#4a2a10", 0.26), 3.6 * s, 14) },
    { bg: tone.deep, html: patternOn("rows", mix(tone.deep, "#ffffff", 0.16), 3 * s, 0) },
    { bg: mix(tone.bg, "#ffffff", 0.42), html: patternOn("furrow", mix(tone.bg, "#ffffff", 0.12), 3 * s, 90) },
    { bg: tone.line, html: patternOn("paddy", mix(tone.line, tone.ink, 0.28), 3 * s, 0) },
  ];
  const v = seed % 3;
  const areas = tall
    ? [
        ["a a a b b", "a a a b b", "a a a c c", "d d e c c"],
        ["b b a a a", "b b a a a", "c c a a a", "c c d d e"],
        ["a a a d d", "a a a d d", "b b e e e", "b b c c c"],
      ][v]
    : [
        ["a a a b b", "a a a c c", "d d e c c"],
        ["b b a a a", "c c a a a", "c c d d e"],
        ["a a a d d", "a a a c c", "b b e c c"],
      ][v];
  const names = ["a", "b", "c", "d", "e"];
  const grid = `<div class="grid" style="grid-template-areas:${areas.map((r) => `'${r}'`).join(" ")};gap:${10 * s}px">${plots
    .map((p, i) => `<div class="plot" style="grid-area:${names[i]};background:${p.bg}">${p.html}</div>`)
    .join("")}</div>`;
  const panel = `<div class="panel">
      ${BRAND ? `<div class="brand">${BRAND}</div>` : ""}
      <h1>${product.title}</h1>
      <p class="local">${local.map((l) => `<span${isLatin(l) ? "" : ' class="script"'}>${l}</span>`).join("")}</p>
      <div class="foot"><span>${pack.line}</span><b>${weight}</b></div>
    </div>`;
  const body = tall
    ? `<div class="front tall">${grid}${panel}</div>`
    : `<div class="front wide" style="width:${front}px">${grid}${panel}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face{font-family:Anek;src:url(${font("anek-latin.woff2")}) format("woff2");font-weight:400 800;font-stretch:75% 125%}
    @font-face{font-family:AnekT;src:url(${font("anek-tamil.woff2")}) format("woff2");unicode-range:U+0B80-0BFF}
    @font-face{font-family:AnekD;src:url(${font("anek-devanagari.woff2")}) format("woff2");unicode-range:U+0900-097F}
    *{box-sizing:border-box;margin:0}
    body{width:${W}px;height:${H}px;background:${tone.bg};font-family:Anek,AnekT,AnekD,sans-serif;color:${tone.deep};overflow:hidden;position:relative;-webkit-font-smoothing:antialiased}
    .ground{position:absolute;inset:0;overflow:hidden}
    .ground i,.plot i{position:absolute;inset:-60%;display:block}
    .front{position:absolute;top:0;bottom:0;left:50%;transform:translateX(-50%);background:#fff;display:flex;flex-direction:column}
    .front.tall{width:100%;padding:${96 * s}px 0 0}
    .grid{flex:1;display:grid;grid-template-columns:repeat(5,1fr);grid-auto-rows:1fr;min-height:0}
    .plot{position:relative;overflow:hidden}
    .panel{background:#fff;padding:${(tall ? 44 : 34) * s}px ${54 * s}px ${(tall ? 58 : 34) * s}px;position:relative}
    .brand{font-weight:700;font-size:${40 * s}px;letter-spacing:.01em;margin-bottom:${14 * s}px}
    h1{font-weight:760;font-stretch:78%;line-height:.92;letter-spacing:-.012em;font-size:${(tall ? 150 : 132) * s}px;text-wrap:balance}
    .local{display:flex;flex-wrap:wrap;gap:0 ${22 * s}px;font-size:${(tall ? 46 : 42) * s}px;font-weight:500;margin-top:${18 * s}px;line-height:1.25;opacity:.92}
    .foot{display:flex;justify-content:space-between;align-items:baseline;border-top:${5 * s}px solid ${tone.deep};margin-top:${26 * s}px;padding-top:${20 * s}px;font-size:${(tall ? 44 : 40) * s}px;font-weight:600}
    .foot b{font-weight:760;font-stretch:84%;font-size:${(tall ? 64 : 58) * s}px;line-height:1}
  </style></head><body><div class="ground">${patternOn(pattern, tone.line, 3.4 * s)}</div>${body}
  <script>
    // Shrink long names until they fit on two lines (three on tall packs).
    const h=document.querySelector('h1');let f=parseFloat(getComputedStyle(h).fontSize);const max=${tall ? 3 : 2};
    const lines=()=>Math.round(h.getBoundingClientRect().height/(f*.92));
    while((lines()>max||h.scrollWidth>h.clientWidth+1)&&f>40){f-=4;h.style.fontSize=f+'px'}
    const p=document.querySelector('.panel');const front=document.querySelector('.front');
    while(p.offsetHeight>front.offsetHeight*${tall ? 0.52 : 0.72}&&f>40){f-=4;h.style.fontSize=f+'px'}
  </script></body></html>`;
}

/** Plain side of a carton: ground colour and pattern with the name set small. */
function side(product, tone, pattern) {
  const css = patternCss(pattern, tone.line, 3.4);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face{font-family:Anek;src:url(${font("anek-latin.woff2")}) format("woff2");font-weight:400 800;font-stretch:75% 125%}
    *{margin:0}body{width:460px;height:1350px;background:${tone.bg};position:relative;overflow:hidden;font-family:Anek}
    i{position:absolute;inset:0;background-image:${css.backgroundImage};background-size:${css.backgroundSize}}
    p{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-90deg);white-space:nowrap;background:${tone.bg};padding:8px 26px;color:${tone.ink};font-weight:740;font-stretch:80%;font-size:84px;line-height:1.05}
  </style></head><body><i></i><p>${product.title}</p></body></html>`;
}

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
const page = await browser.newPage();
const manifest = {};
for (const product of [...PANTRY_PRODUCTS, ...MORE_PRODUCTS]) {
  const pack = PACKS[product.slug];
  if (!pack) continue;
  const category = DEMO_CATEGORIES.find((c) => c.slug === product.category);
  const tone = TONES[category.tone];
  manifest[product.slug] = { ...pack, tone, category: product.category };
  if (only && !only.includes(product.slug)) continue;
  const [width, height] = SIZE[pack.type];
  await page.setViewportSize({ width, height });
  await page.setContent(design(product, pack, tone, category.pattern), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(out, `${product.slug}.png`) });
  if (pack.type === "carton" || pack.type === "soap") {
    await page.setViewportSize({ width: 460, height: 1350 });
    await page.setContent(side(product, tone, category.pattern), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(out, `${product.slug}-side.png`) });
  }
}
writeFileSync(path.join(out, "packs.json"), JSON.stringify(manifest, null, 1));
await browser.close();
console.log("labels:", Object.keys(manifest).length);
