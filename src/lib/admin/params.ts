/** Helpers for lists whose search, filters and page number live in the page address. */

export type SearchParams = Record<string, string | string[] | undefined>;

/** One text value from the address ("" when missing), cut to a sensible length. */
export function param(params: SearchParams, key: string, max = 100): string {
  const v = params[key];
  return (Array.isArray(v) ? v[0] : v)?.slice(0, max).trim() ?? "";
}

/** One value out of a fixed list, or the first of the list. */
export function oneOf<T extends string>(params: SearchParams, key: string, allowed: readonly T[], fallback: T = allowed[0]!): T {
  const v = param(params, key) as T;
  return allowed.includes(v) ? v : fallback;
}

export function pageOf(params: SearchParams, size = 50) {
  const page = Math.min(10_000, Math.max(1, Math.trunc(Number(param(params, "page")) || 1)));
  return { page, size, offset: (page - 1) * size };
}

/** The same address with some values changed (null removes one). */
export function hrefWith(path: string, params: SearchParams, changes: Record<string, string | null>): string {
  const next = new URLSearchParams();
  for (const key of Object.keys(params)) {
    const v = param(params, key, 500);
    if (v && !(key in changes)) next.set(key, v);
  }
  for (const [key, v] of Object.entries(changes)) if (v) next.set(key, v);
  return next.size ? `${path}?${next}` : path;
}

/** Text for a LIKE search, with its wildcards made harmless. */
export const like = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
