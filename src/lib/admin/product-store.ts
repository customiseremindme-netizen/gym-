import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import type { Json } from "@/lib/db/database.types";
import { getReadyPool } from "@/lib/db/install";
import { all } from "@/lib/db/rpc/helpers";
import { toRows, type ReadyProduct } from "@/lib/products/schema";
import { slugify } from "@/lib/validation/common";
import { check, UserFacingError } from "./action";

/** Writes products into the database. Used by the product page and the spreadsheet import. */

/** An error that belongs to one field, like "packs.0.sku". */
export const fieldError = (path: string, message: string) => new z.ZodError([{ code: "custom", path: path.split("."), message, input: "" }]);

/** SKUs that other products use, in capitals. */
async function takenSkus(productId: string | null): Promise<Set<string>> {
  const pool = await getReadyPool();
  const rows = await all(pool, "SELECT UPPER(sku) AS sku FROM product_variants WHERE product_id <> ?", [productId ?? ""]);
  return new Set(rows.map((r) => String(r.sku)));
}

/** A web address that no other product has: "wild-honey", "wild-honey-2" … */
export async function freeProductSlug(wanted: string): Promise<string> {
  const base = (slugify(wanted) || "product").slice(0, 110);
  const pool = await getReadyPool();
  const rows = await all(pool, "SELECT slug FROM products WHERE slug = ? OR slug LIKE ?", [base, `${base}-%`]);
  const taken = new Set(rows.map((r) => String(r.slug)));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/** Creates (id null) or changes a product that passed the checks. */
export async function storeProduct(db: Db, id: string | null, ready: ReadyProduct) {
  const rows = toRows(ready, await takenSkus(id));
  const { data, error } = await db.rpc("save_product", {
    p_id: id,
    p_product: rows.product as unknown as Json,
    p_packs: rows.packs as unknown as Json,
    p_pictures: rows.pictures as unknown as Json,
    p_collections: rows.collections,
  });
  if (error) {
    const [code, detail] = error.message.split(":");
    if (code === "SLUG_TAKEN") throw fieldError("slug", "Another product has this web address already");
    if (code === "SKU_TAKEN") {
      const i = rows.packs.findIndex((p) => p.sku.toUpperCase() === String(detail).toUpperCase());
      throw fieldError(`packs.${Math.max(0, i)}.sku`, `Another product has the SKU ${detail}`);
    }
    if (code === "PRODUCT_NOT_FOUND") throw new UserFacingError("This product was deleted in the meantime.");
    if (code === "VARIANT_NOT_FOUND") throw new UserFacingError("Somebody changed the packs in the meantime. Please open the page again.");
    if (error.message.includes("inventory.write")) throw new UserFacingError("You may not change the stock. Leave the stock as it is, or ask the owner.");
  }
  return check({ data, error }, "Could not save the product.").data!;
}
