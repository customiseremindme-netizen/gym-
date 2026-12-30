import "server-only";
import { getReadyPool } from "@/lib/db/install";
import { all, GOODS_STILL_HERE } from "@/lib/db/rpc/helpers";
import { paiseToRupeesInput } from "@/lib/money";
import type { BulkProduct } from "@/lib/products/bulk";

/** Products (or only some of their packs) for the bulk editor, in alphabetical order. */
export async function loadBulk(ids: string[], byPack: boolean): Promise<BulkProduct[]> {
  if (!ids.length) return [];
  const pool = await getReadyPool();
  const marks = ids.map(() => "?").join(", ");
  const rows = await all(
    pool,
    `SELECT p.id, p.title, p.status, p.category_id, p.vendor, p.product_type, p.tags, p.is_featured, p.hsn_code, p.gst_rate,
            (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.created_at LIMIT 1) AS image,
            v.id AS pack_id, v.title AS pack, v.sku, v.barcode, v.price_paise, v.mrp_paise, v.cost_paise, v.stock, v.track_stock, v.low_stock_threshold, v.weight_grams,
            COALESCE(h.n, 0) AS held
       FROM products p JOIN product_variants v ON v.product_id = p.id
       LEFT JOIN (SELECT oi.variant_id, SUM(oi.quantity - oi.shipped_quantity) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE ${GOODS_STILL_HERE} AND oi.variant_id IS NOT NULL GROUP BY oi.variant_id) h ON h.variant_id = v.id
      WHERE ${byPack ? `v.id IN (${marks}) AND v.track_stock = 1` : `p.id IN (${marks})`}
      ORDER BY p.title, p.id, v.sort_order LIMIT 2000`,
    ids,
  );
  const products = new Map<string, BulkProduct>();
  for (const r of rows) {
    const id = String(r.id);
    if (!products.has(id)) {
      const tags = typeof r.tags === "string" ? (JSON.parse(r.tags) as string[]) : ((r.tags as string[] | null) ?? []);
      products.set(id, {
        id,
        title: String(r.title),
        image: r.image ? String(r.image) : null,
        status: String(r.status),
        cells: {
          title: String(r.title),
          status: String(r.status),
          category_id: r.category_id ? String(r.category_id) : "",
          vendor: r.vendor ? String(r.vendor) : "",
          product_type: r.product_type ? String(r.product_type) : "",
          tags: tags.join(", "),
          is_featured: Number(r.is_featured) ? "1" : "",
          hsn_code: r.hsn_code ? String(r.hsn_code) : "",
          gst_rate: r.gst_rate === null ? "" : String(Number(r.gst_rate)),
        },
        packs: [],
      });
    }
    const tracked = Number(r.track_stock) === 1;
    const held = Math.max(0, Number(r.held));
    const stock = Number(r.stock);
    products.get(id)!.packs.push({
      id: String(r.pack_id),
      title: String(r.pack),
      sku: String(r.sku),
      tracked,
      inOrders: held,
      cells: {
        price: paiseToRupeesInput(Number(r.price_paise)),
        mrp: Number(r.mrp_paise) > Number(r.price_paise) ? paiseToRupeesInput(Number(r.mrp_paise)) : "",
        cost: r.cost_paise === null ? "" : paiseToRupeesInput(Number(r.cost_paise)),
        stock: tracked ? String(stock) : "",
        shelf: tracked ? String(Math.max(0, stock + held)) : "",
        lowAt: String(r.low_stock_threshold),
        sku: String(r.sku),
        barcode: r.barcode ? String(r.barcode) : "",
        weight: Number(r.weight_grams) ? String(r.weight_grams) : "",
      },
    });
  }
  return [...products.values()];
}
