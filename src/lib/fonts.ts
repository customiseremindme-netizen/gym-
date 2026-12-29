import localFont from "next/font/local";

/*
 * Self-hosted, trimmed fonts (SIL Open Font License, see src/fonts/README.md).
 * Anek Latin carries the whole shop: narrow and bold for headings, normal width
 * for text. The Tamil and Devanagari cuts load only when a page uses those letters.
 */
export const anek = localFont({
  src: "../fonts/anek-latin.woff2",
  variable: "--font-anek",
  weight: "400 800",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "75% 125%" }],
  fallback: ["system-ui", "Segoe UI", "Arial", "sans-serif"],
});

export const anekTamil = localFont({
  src: "../fonts/anek-tamil.woff2",
  variable: "--font-anek-tamil",
  weight: "400 800",
  display: "swap",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0B82-0BFA" }],
  adjustFontFallback: false,
});

export const anekDevanagari = localFont({
  src: "../fonts/anek-devanagari.woff2",
  variable: "--font-anek-devanagari",
  weight: "400 800",
  display: "swap",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0900-097F, U+1CD0-1CF9, U+A8E0-A8FF" }],
  adjustFontFallback: false,
});

/** The admin is set in Inter. */
export const inter = localFont({
  src: "../fonts/inter-latin.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
  preload: false,
  fallback: ["system-ui", "Segoe UI", "Arial", "sans-serif"],
});
