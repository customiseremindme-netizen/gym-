/** What the admin's pickers can choose from. Shared by the server and the browser. */
export const PICK_KINDS = ["products", "variants", "categories", "collections", "customers", "links"] as const;
export type PickKind = (typeof PICK_KINDS)[number];

export type PickAddress = { full_name: string; phone: string; line1: string; line2: string; landmark: string; city: string; state: string; pincode: string };

export type PickItem = {
  id: string;
  title: string;
  hint?: string;
  image?: string | null;
  badge?: string;
  /** The product a pack belongs to. */
  group?: { id: string; title: string; image: string | null; badge?: string };
  pricePaise?: number;
  mrpPaise?: number;
  /** Packs left (null = not counted). */
  stock?: number | null;
  /** A category inside another one. */
  inset?: boolean;
  customer?: { name: string; email: string; phone: string; address: PickAddress | null };
};
