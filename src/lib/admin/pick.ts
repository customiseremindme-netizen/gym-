import "server-only";
import type { Permission } from "@/lib/auth/permissions";
import { getReadyPool } from "@/lib/db/install";
import { all } from "@/lib/db/rpc/helpers";
import { hasEmail } from "@/lib/orders/contact";
import { publicPathFor } from "./content-paths";
import { like } from "./params";
import { PICK_KINDS, type PickAddress, type PickItem, type PickKind } from "./pick-types";

const LIMIT = 80;
const IMAGE = "(SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.created_at LIMIT 1)";
const STATE: Record<string, string> = { draft: "Draft", archived: "Archived" };

export const isPickKind = (kind: string): kind is PickKind => (PICK_KINDS as readonly string[]).includes(kind);

/** Who may search what. Staff who pack orders see customers through their orders anyway. */
export const mayPick = (kind: PickKind, can: ReadonlySet<Permission>) =>
  kind === "customers" ? can.has("customers.read") || can.has("orders.write") : kind === "links" ? can.has("content.write") || can.has("marketing.write") : can.has("products.read");

/**
 * Finds things to choose from in the admin's pickers, by text or by id. Things asked for by id
 * come back in the same order, whatever their state, so a saved choice can always be shown.
 */
export async function pick(kind: PickKind, { q = "", ids = [] }: { q?: string; ids?: string[] }): Promise<PickItem[]> {
  const byId = ids.length > 0;
  const marks = ids.map(() => "?").join(", ");
  const items = await FIND[kind](q.trim(), ids, byId, marks);
  if (!byId) return items;
  const found = new Map(items.map((i) => [i.id, i]));
  return ids.map((id) => found.get(id)).filter((i): i is PickItem => !!i);
}

/** Pages every shop has. */
const SHOP_PAGES: [path: string, name: string][] = [
  ["/", "Homepage"],
  ["/shop", "All products"],
  ["/recipes", "Recipes"],
  ["/journal", "Journal"],
  ["/about", "About us"],
  ["/contact", "Contact"],
  ["/faqs", "Questions and answers"],
  ["/track-order", "Track an order"],
  ["/gift-cards", "Gift card balance"],
  ["/wholesale", "Wholesale"],
  ["/account", "Customer account"],
  ["/wishlist", "Saved products"],
];

const PAGE_KINDS: Record<string, string> = { page: "Page", policy: "Policy", post: "Journal post", recipe: "Recipe" };

type Find = (q: string, ids: string[], byId: boolean, marks: string) => Promise<PickItem[]>;

const FIND: Record<PickKind, Find> = {
  async products(q, ids, byId, marks) {
    const pool = await getReadyPool();
    const text = like(q);
    const rows = await all(
      pool,
      `SELECT p.id, p.title, p.status, c.name AS category, ${IMAGE} AS image, (SELECT MIN(v.price_paise) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) AS price
         FROM products p LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${byId ? `p.id IN (${marks})` : "p.status <> 'archived' AND (p.title LIKE ? OR p.vendor LIKE ? OR c.name LIKE ? OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.sku LIKE ?))"}
        ORDER BY p.status = 'published' DESC, p.title LIMIT ${byId ? 500 : LIMIT}`,
      byId ? ids : [text, text, text, text],
    );
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      hint: r.category ? String(r.category) : undefined,
      image: r.image ? String(r.image) : null,
      badge: STATE[String(r.status)],
      pricePaise: r.price === null ? undefined : Number(r.price),
    }));
  },

  async variants(q, ids, byId, marks) {
    const pool = await getReadyPool();
    const text = like(q);
    const rows = await all(
      pool,
      `SELECT v.id, v.title, v.sku, v.price_paise, v.mrp_paise, v.stock, v.track_stock, v.allow_backorder, v.is_active, p.id AS product_id, p.title AS product, p.status, ${IMAGE} AS image
         FROM product_variants v JOIN products p ON p.id = v.product_id
        WHERE ${byId ? `v.id IN (${marks})` : "v.is_active = 1 AND p.status <> 'archived' AND (p.title LIKE ? OR v.sku LIKE ? OR v.barcode = ? OR p.vendor LIKE ?)"}
        ORDER BY p.status = 'published' DESC, p.title, v.sort_order LIMIT ${byId ? 500 : 150}`,
      byId ? ids : [text, text, q, text],
    );
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      hint: String(r.sku ?? ""),
      group: { id: String(r.product_id), title: String(r.product), image: r.image ? String(r.image) : null, badge: STATE[String(r.status)] },
      pricePaise: Number(r.price_paise),
      mrpPaise: Number(r.mrp_paise),
      stock: Number(r.track_stock) === 1 && Number(r.allow_backorder) !== 1 ? Number(r.stock) : null,
    }));
  },

  async categories(q, ids, byId, marks) {
    const pool = await getReadyPool();
    const text = like(q);
    const rows = await all(
      pool,
      `SELECT c.id, c.name, c.is_active, c.parent_id, m.name AS parent, m.sort_order AS parent_order, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS n
         FROM categories c LEFT JOIN categories m ON m.id = c.parent_id
        WHERE ${byId ? `c.id IN (${marks})` : "c.name LIKE ? OR m.name LIKE ?"}
        ORDER BY COALESCE(m.sort_order, c.sort_order), COALESCE(m.name, c.name), c.parent_id IS NOT NULL, c.sort_order, c.name LIMIT 300`,
      byId ? ids : [text, text],
    );
    return rows.map((r) => ({
      id: String(r.id),
      title: r.parent && (byId || q) ? `${r.parent} › ${r.name}` : String(r.name),
      hint: `${r.n} ${Number(r.n) === 1 ? "product" : "products"}`,
      badge: Number(r.is_active) ? undefined : "Hidden",
      inset: !!r.parent_id && !q,
    }));
  },

  async collections(q, ids, byId, marks) {
    const pool = await getReadyPool();
    const rows = await all(pool, `SELECT id, title, kind, is_active FROM collections WHERE ${byId ? `id IN (${marks})` : "title LIKE ?"} ORDER BY title LIMIT 300`, byId ? ids : [like(q)]);
    return rows.map((r) => ({ id: String(r.id), title: String(r.title), hint: r.kind === "smart" ? "Fills itself by rules" : "Picked by hand", badge: Number(r.is_active) ? undefined : "Hidden" }));
  },

  /** Customers are known by their email address, with or without an account. */
  async customers(q, ids, byId, marks) {
    const pool = await getReadyPool();
    const digits = q.replace(/\D/g, "");
    const text = like(q);
    const phone = digits.length >= 4 ? like(digits) : text;
    const where = byId ? `email IN (${marks})` : "(email LIKE ? OR name LIKE ? OR phone LIKE ?)";
    const values = byId ? ids.map((e) => e.toLowerCase()) : [text, text, phone];
    const rows = await all(
      pool,
      `SELECT email, MAX(name) AS name, MAX(phone) AS phone, MAX(at) AS at FROM (
         SELECT LOWER(email) AS email, full_name AS name, phone, created_at AS at FROM profiles WHERE email IS NOT NULL
         UNION ALL
         SELECT LOWER(email), customer_name, phone, created_at FROM orders
       ) x WHERE ${where} GROUP BY email ORDER BY at DESC LIMIT 25`,
      values,
    );
    if (rows.length === 0) return [];
    const emails = rows.map((r) => String(r.email));
    const list = emails.map(() => "?").join(", ");
    const [orders, saved] = await Promise.all([
      all(pool, `SELECT LOWER(email) AS email, shipping_address FROM orders WHERE LOWER(email) IN (${list}) ORDER BY created_at DESC LIMIT 400`, emails),
      all(pool, `SELECT LOWER(p.email) AS email, a.* FROM addresses a JOIN profiles p ON p.id = a.user_id WHERE LOWER(p.email) IN (${list}) ORDER BY a.is_default DESC, a.created_at DESC LIMIT 200`, emails),
    ]);
    const address = new Map<string, PickAddress>();
    for (const row of [...saved, ...orders.map((o) => ({ ...(typeof o.shipping_address === "string" ? (JSON.parse(o.shipping_address) as object) : (o.shipping_address as object)), email: o.email }))]) {
      const a = row as Record<string, unknown>;
      const email = String(a.email);
      if (address.has(email) || !a.line1) continue;
      const of = (key: string) => (a[key] ? String(a[key]) : "");
      address.set(email, { full_name: of("full_name"), phone: of("phone"), line1: of("line1"), line2: of("line2"), landmark: of("landmark"), city: of("city"), state: of("state"), pincode: of("pincode") });
    }
    return rows.map((r) => {
      const email = String(r.email);
      const known = hasEmail(email);
      return {
        id: email,
        title: String(r.name || (known ? email : r.phone)),
        hint: [known ? email : null, r.phone ? String(r.phone) : null].filter(Boolean).join(", "),
        customer: { name: String(r.name ?? ""), email: known ? email : "", phone: String(r.phone ?? ""), address: address.get(email) ?? null },
      };
    });
  },

  /** Places inside the shop a button or menu can lead to. Their id is their address. */
  async links(q, ids, byId) {
    const pool = await getReadyPool();
    const text = like(q);
    /** For addresses: the last part of those that start like this. */
    const slugs = (folder: string) => ids.filter((id) => id.startsWith(`${folder}/`)).map((id) => id.slice(folder.length + 1));
    const find = async (sql: (where: string) => string, column: string, words: string[], wanted: string[]) => {
      if (byId) return wanted.length ? all(pool, sql(`${column} IN (${wanted.map(() => "?").join(", ")})`), wanted) : [];
      return all(pool, sql(`(${words.map((w) => `${w} LIKE ?`).join(" OR ")})`), words.map(() => text));
    };
    const [categories, collections, pages, products] = await Promise.all([
      find((w) => `SELECT c.name, c.slug, c.is_active, m.name AS parent FROM categories c LEFT JOIN categories m ON m.id = c.parent_id WHERE ${w} ORDER BY COALESCE(m.sort_order, c.sort_order), c.parent_id IS NOT NULL, c.sort_order LIMIT 60`, "c.slug", ["c.name", "m.name"], slugs("/categories")),
      find((w) => `SELECT title, slug, is_active FROM collections WHERE ${w} ORDER BY title LIMIT 40`, "slug", ["title"], slugs("/collections")),
      find(
        (w) => `SELECT d.kind, d.slug, d.title, EXISTS (SELECT 1 FROM cms_pages p WHERE p.group_id = d.group_id AND p.state = 'published') AS live FROM cms_pages d WHERE d.state = 'draft' AND ${w} ORDER BY FIELD(d.kind, 'page', 'policy', 'recipe', 'post'), d.title LIMIT 60`,
        "d.slug",
        ["d.title"],
        ["/pages", "/policies", "/recipes", "/journal"].flatMap(slugs),
      ),
      // Products only come up when somebody searches for them.
      byId || q ? find((w) => `SELECT title, slug, status FROM products WHERE status <> 'archived' AND ${w} ORDER BY status = 'published' DESC, title LIMIT 25`, "slug", ["title"], slugs("/products")) : [],
    ]);
    return [
      ...SHOP_PAGES.filter(([path, name]) => (byId ? ids.includes(path) : name.toLowerCase().includes(q.toLowerCase()))).map(([id, title]) => ({ id, title, hint: "Shop page" })),
      ...categories.map((c) => ({ id: `/categories/${c.slug}`, title: String(c.name), hint: c.parent ? `Category in ${c.parent}` : "Category", badge: Number(c.is_active) ? undefined : "Hidden" })),
      ...collections.map((c) => ({ id: `/collections/${c.slug}`, title: String(c.title), hint: "Collection", badge: Number(c.is_active) ? undefined : "Hidden" })),
      ...pages.filter((p) => p.slug !== "about").map((p) => ({ id: publicPathFor(String(p.kind), String(p.slug)), title: String(p.title), hint: PAGE_KINDS[String(p.kind)], badge: Number(p.live) ? undefined : "Hidden" })),
      ...products.map((p) => ({ id: `/products/${p.slug}`, title: String(p.title), hint: "Product", badge: STATE[String(p.status)] })),
    ];
  },
};
