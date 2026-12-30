import { linkSchema } from "@/lib/validation/common";

/** Rules for old addresses (Online store, Redirects), shared by the form, its server actions and the shop. */

/** An old address as it is kept and looked up: without the domain, the part after "?" and the last slash, in small letters. */
export function oldAddress(text: string): string {
  let t = text.trim().replace(/^[a-z]+:\/\/[^/]*/i, "");
  // "myoldshop.in/product/rice", typed without https://
  t = t.replace(/^(?![^/]*\.(?:php|html?|aspx?|jsp)\/)[a-z0-9-]+(?:\.[a-z0-9-]+)+(?=\/)/i, "");
  t = t.split(/[?#]/)[0]!;
  try {
    t = decodeURIComponent(t);
  } catch {
    // A stray "%": kept as it was typed.
  }
  t = `/${t}`.replace(/\/{2,}/g, "/").toLowerCase();
  return t.length > 1 ? t.replace(/\/$/, "") : t;
}

/** Pages that always answer, so a redirect from them would never be used. */
const OWN = /^\/(admin|api|auth|login|register|account|cart|checkout|orders|setup|preview|invoice|pay|photo|media|review-media|_next)(\/|$)/;

export type RedirectProblem = { field: "from" | "to"; message: string };

/** What is wrong with a redirect, or null. `others` are the ones that exist already (from, to). */
export function redirectProblem(from: string, to: string, others: ReadonlyMap<string, string>): RedirectProblem | null {
  if (from === "/") return { field: "from", message: "Enter the old address, such as /product/red-rice. Your homepage can't lead away." };
  if (from.length > 300) return { field: "from", message: "This address is too long" };
  if (/\s/.test(from)) return { field: "from", message: "An address has no spaces in it" };
  if (OWN.test(from)) return { field: "from", message: "This address belongs to a part of the shop that is always there" };
  if (!to) return { field: "to", message: "Choose where visitors should go" };
  if (!linkSchema.safeParse(to).success || /^(mailto|tel):/i.test(to)) return { field: "to", message: "Use a page of your shop, or a full https:// address" };
  let at = to;
  const been = new Set([from]);
  while (at.startsWith("/")) {
    const here = oldAddress(at);
    if (been.has(here)) return { field: "to", message: been.size === 1 ? "The old and the new address are the same" : "Visitors would go round in a circle: this page leads back to the old address" };
    been.add(here);
    at = others.get(here) ?? "";
  }
  return null;
}

export type RedirectLine = { from: string; to: string };

/** Reads a pasted list: one redirect per line, old and new address with a comma, a tab or an arrow between them. */
export function readRedirectLines(text: string): { lines: RedirectLine[]; problems: string[] } {
  const lines = new Map<string, string>();
  const problems: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const parts = line
      .split(/\t|,|;|=>|->|→|\s+/)
      .map((p) => p.trim().replace(/^"|"$/g, ""))
      .filter(Boolean);
    // The first line of a spreadsheet often names its columns.
    if (i === 0 && !line.includes("/")) return;
    if (parts.length !== 2) {
      problems.push(`Line ${i + 1}: write the old and the new address, with a comma between them.`);
      return;
    }
    const from = oldAddress(parts[0]!);
    if (lines.has(from)) problems.push(`Line ${i + 1}: ${from} is in the list twice.`);
    lines.set(from, parts[1]!);
  });
  const list = [...lines].map(([from, to]) => ({ from, to }));
  return { lines: list, problems };
}
