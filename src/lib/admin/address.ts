import type { PickAddress } from "./pick-types";

/** A stored address with every field filled in, for forms. */
export function toPickAddress(value: unknown): PickAddress {
  const a = (value ?? {}) as Record<string, string | null | undefined>;
  return { full_name: a.full_name ?? "", phone: a.phone ?? "", line1: a.line1 ?? "", line2: a.line2 ?? "", landmark: a.landmark ?? "", city: a.city ?? "", state: a.state ?? "", pincode: a.pincode ?? "" };
}

/** The lines of an address as they go on a parcel. */
export function addressLines(a: PickAddress): string[] {
  return [a.full_name, a.line1, a.line2, a.landmark, [a.city, a.pincode].filter(Boolean).join(" "), a.state].filter(Boolean);
}
