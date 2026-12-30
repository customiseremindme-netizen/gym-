const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Brings freshly loaded values into a form that may hold unsaved changes: what somebody
 * changed stays as typed, everything else takes the fresh value.
 *
 * `base` is what the form started from. Fields that only make sense together (the choices
 * of a product and its packs) are named in `together`: a change in one of them keeps them all.
 */
export function adopt<T extends object>(base: T, fresh: T, now: T, together: (keyof T & string)[][] = []): T {
  const changed = new Set((Object.keys(now) as (keyof T & string)[]).filter((key) => !same(now[key], base[key])));
  for (const group of together) {
    if (group.some((key) => changed.has(key))) for (const key of group) changed.add(key);
  }
  const next = { ...fresh };
  for (const key of changed) next[key] = now[key];
  return next;
}
