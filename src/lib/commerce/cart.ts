import "server-only";
import { cookies } from "next/headers";
import { getServiceDb, type Db } from "@/lib/db/client";
import { getSessionUser } from "@/lib/auth/session";
import { getPublicSettings } from "@/lib/settings";
import { logError } from "@/lib/monitoring";
import { categoryPath, getCatalog, getCategories, sellable, UNCOUNTED, type CatalogImage } from "@/lib/data/catalog";
import type { ToneName } from "@/lib/design/tones";
import { loadActiveZones, quoteLines } from "./checkout";
import { getDeliverTo } from "./deliver-to";
import { offersInBasket, type BasketOffer } from "./offers";
import { findShippingZone } from "./shipping";
import type { AppliedDiscount, QuoteLine } from "./types";

/**
 * Server-side shopping cart.
 *
 * Carts live in the database and are only ever read or written by trusted
 * server code. A guest cart is identified by a random, httpOnly cookie; a
 * signed-in customer's cart is linked to their account, and a guest cart is
 * merged into it when they sign in.
 */

export const CART_COOKIE = "shop_cart";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 60; // 60 days
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CartRow = {
  id: string;
  user_id: string | null;
  discount_code: string | null;
  email: string | null;
  recovery_consent: boolean;
};

export type CartLine = {
  variantId: string;
  productId: string;
  productSlug: string;
  title: string;
  variantTitle: string;
  sku: string;
  image: CatalogImage | null;
  tone: ToneName;
  unitPricePaise: number;
  mrpPaise: number;
  quantity: number;
  lineTotalPaise: number;
  discountPaise: number;
  available: boolean;
  isPerishable: boolean;
  maxQuantity: number;
  problem: string | null;
};

export type CartView = {
  id: string | null;
  lines: CartLine[];
  itemCount: number;
  subtotalPaise: number;
  mrpTotalPaise: number;
  discountPaise: number;
  discounts: AppliedDiscount[];
  code: string | null;
  codeError: string | null;
  /** Offers shown in the shop that this basket doesn't use yet. */
  offers: BasketOffer[];
  /** How far the basket is from free delivery (null = no such offer for this area). */
  freeDelivery: { thresholdPaise: number; remainingPaise: number } | null;
  /** Goods after offers; delivery is worked out at checkout. */
  totalPaise: number;
};

export const EMPTY_CART: CartView = {
  id: null,
  lines: [],
  itemCount: 0,
  subtotalPaise: 0,
  mrpTotalPaise: 0,
  discountPaise: 0,
  discounts: [],
  code: null,
  codeError: null,
  offers: [],
  freeDelivery: null,
  totalPaise: 0,
};

async function readCartCookie(): Promise<string | null> {
  const value = (await cookies()).get(CART_COOKIE)?.value ?? null;
  return value && UUID_RE.test(value) ? value : null;
}

async function writeCartCookie(cartId: string) {
  try {
    (await cookies()).set(CART_COOKIE, cartId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: COOKIE_MAX_AGE,
    });
  } catch {
    // Cookies are read-only while rendering a Server Component; ignore.
  }
}

const CART_COLUMNS = "id, user_id, discount_code, email, recovery_consent";

async function mergeCarts(admin: Db, fromId: string, intoId: string) {
  const { data: items } = await admin.from("cart_items").select("variant_id, quantity").eq("cart_id", fromId);
  for (const item of items ?? []) {
    const { data: existing } = await admin
      .from("cart_items")
      .select("quantity")
      .eq("cart_id", intoId)
      .eq("variant_id", item.variant_id)
      .maybeSingle();
    const quantity = Math.min(99, (existing?.quantity ?? 0) + item.quantity);
    await admin
      .from("cart_items")
      .upsert({ cart_id: intoId, variant_id: item.variant_id, quantity }, { onConflict: "cart_id,variant_id" });
  }
  await admin.from("cart_items").delete().eq("cart_id", fromId);
  await admin.from("carts").update({ status: "merged" }).eq("id", fromId);
}

/**
 * Finds the visitor's active cart. When `create` is true a new cart is made
 * if none exists. Handles guest → account merging on sign-in.
 */
export async function resolveCart(options: { create: boolean; userId?: string }): Promise<CartRow | null> {
  const admin = getServiceDb();
  if (!admin) return null;
  // Right after sign-in the new session is passed in directly.
  const user = options.userId ? { id: options.userId } : await getSessionUser();
  const cookieId = await readCartCookie();

  let cookieCart: CartRow | null = null;
  if (cookieId) {
    const { data } = await admin.from("carts").select(CART_COLUMNS).eq("id", cookieId).eq("status", "active").maybeSingle();
    cookieCart = data;
  }

  if (!user) {
    // A guest may only use a cart that does not belong to an account.
    if (cookieCart && cookieCart.user_id === null) return cookieCart;
    if (!options.create) return null;
    const { data, error } = await admin.from("carts").insert({}).select(CART_COLUMNS).single();
    if (error || !data) {
      logError("cart.create", error);
      return null;
    }
    await writeCartCookie(data.id);
    return data;
  }

  const { data: userCart } = await admin
    .from("carts")
    .select(CART_COLUMNS)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (userCart) {
    if (cookieCart && cookieCart.id !== userCart.id && cookieCart.user_id === null) {
      await mergeCarts(admin, cookieCart.id, userCart.id);
    }
    if (cookieId !== userCart.id) await writeCartCookie(userCart.id);
    return userCart;
  }

  if (cookieCart && cookieCart.user_id === null) {
    const { data } = await admin
      .from("carts")
      .update({ user_id: user.id })
      .eq("id", cookieCart.id)
      .select(CART_COLUMNS)
      .single();
    return data ?? cookieCart;
  }

  if (!options.create) return null;
  const { data, error } = await admin.from("carts").insert({ user_id: user.id }).select(CART_COLUMNS).single();
  if (error || !data) {
    logError("cart.create", error);
    return null;
  }
  await writeCartCookie(data.id);
  return data;
}

type ItemRow = {
  quantity: number;
  product_variants: {
    id: string;
    title: string;
    sku: string;
    price_paise: number;
    mrp_paise: number;
    stock: number;
    track_stock: boolean;
    allow_backorder: boolean;
    weight_grams: number;
    is_active: boolean;
    products: {
      id: string;
      slug: string;
      title: string;
      status: string;
      category_id: string | null;
      is_perishable: boolean;
      gst_rate: number | null;
      hsn_code: string | null;
      product_images: { url: string; alt: string; kind: string; sort_order: number; variant_id: string | null }[];
    } | null;
  } | null;
};

export type CartQuoteLine = QuoteLine & { image: CatalogImage | null; tone: ToneName };

const VARIANT_FIELDS = `id, title, sku, price_paise, mrp_paise, stock, track_stock, allow_backorder, weight_grams, is_active,
        products ( id, slug, title, status, category_id, is_perishable, gst_rate, hsn_code, product_images ( url, alt, kind, sort_order, variant_id ) )`;

/** Loads cart items with LIVE prices and stock from the database. */
export async function loadCartLines(cartId: string): Promise<CartQuoteLine[]> {
  const db = getServiceDb();
  if (!db) return [];
  const { data, error } = await db.from("cart_items").select(`quantity, product_variants ( ${VARIANT_FIELDS} )`).eq("cart_id", cartId).order("added_at");
  if (error) {
    logError("cart.lines", error);
    return [];
  }
  return toQuoteLines((data ?? []) as unknown as ItemRow[]);
}

/** The same lines for a list of packs (orders made by staff). Keeps the given order. */
export async function loadVariantLines(items: { variantId: string; quantity: number }[]): Promise<CartQuoteLine[]> {
  const db = getServiceDb();
  if (!db || items.length === 0) return [];
  const { data, error } = await db.from("product_variants").select(VARIANT_FIELDS).in("id", items.map((i) => i.variantId));
  if (error) {
    logError("cart.variant_lines", error);
    return [];
  }
  const found = new Map(((data ?? []) as unknown as NonNullable<ItemRow["product_variants"]>[]).map((v) => [v.id, v]));
  return toQuoteLines(items.map((i) => ({ quantity: i.quantity, product_variants: found.get(i.variantId) ?? null })));
}

async function toQuoteLines(all: ItemRow[]): Promise<CartQuoteLine[]> {
  const rows = all.filter((row) => row.product_variants?.products);
  if (rows.length === 0) return [];
  const [categories, catalog] = await Promise.all([getCategories(), getCatalog()]);
  const inCollections = new Map(catalog.map((p) => [p.id, p.collectionIds]));
  return rows.map((row) => {
    const v = row.product_variants!;
    const p = v.products!;
    const path = categoryPath(categories, p.category_id);
    const images = [...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
    const image = images.find((i) => i.variant_id === v.id) ?? images.find((i) => !i.variant_id) ?? images[0];
    const available = sellable(v);
    return {
      variantId: v.id,
      productId: p.id,
      productSlug: p.slug,
      title: p.title,
      variantTitle: v.title,
      sku: v.sku,
      imageUrl: image?.url ?? null,
      image: image ? { url: image.url, alt: image.alt || p.title, kind: image.kind === "cutout" ? "cutout" : "photo" } : null,
      tone: path.at(-1)?.tone ?? "leaf",
      unitPricePaise: v.price_paise,
      mrpPaise: v.mrp_paise,
      quantity: row.quantity,
      weightGrams: v.weight_grams,
      gstRate: p.gst_rate === null ? null : Number(p.gst_rate),
      hsnCode: p.hsn_code,
      stock: available === UNCOUNTED ? Infinity : available,
      available: v.is_active && p.status === "published",
      isPerishable: p.is_perishable,
      categoryIds: path.map((c) => c.id),
      collectionIds: inCollections.get(p.id) ?? [],
    };
  });
}

export async function buildCartView(cart: CartRow | null): Promise<CartView> {
  if (!cart) return EMPTY_CART;
  const [settings, lines, deliverTo, zones] = await Promise.all([getPublicSettings(), loadCartLines(cart.id), getDeliverTo(), loadActiveZones()]);
  if (lines.length === 0) return { ...EMPTY_CART, id: cart.id, code: cart.discount_code };
  const destination = deliverTo ? { pincode: deliverTo.pincode, state: deliverTo.state ?? undefined } : null;
  const quote = await quoteLines({ lines, code: cart.discount_code, destination, paymentMethod: "cod", email: cart.email, userId: cart.user_id });
  const maxPerItem = settings.checkout.max_quantity_per_item;

  const zone = destination ? findShippingZone(zones, destination) : findShippingZone(zones, { state: settings.store.state });
  const threshold = zone?.free_shipping_threshold_paise ?? null;
  const goods = quote.subtotalPaise - quote.discountPaise;

  return {
    id: cart.id,
    lines: quote.lines.map((l, i) => {
      const { image, tone } = lines[i]!;
      let problem: string | null = null;
      if (!l.available) problem = "No longer available";
      else if (l.stock <= 0) problem = "Out of stock";
      else if (l.quantity > l.stock) problem = `Only ${l.stock} left`;
      return {
        variantId: l.variantId,
        productId: l.productId,
        productSlug: l.productSlug,
        title: l.title,
        variantTitle: l.variantTitle,
        sku: l.sku,
        image,
        tone,
        unitPricePaise: l.unitPricePaise,
        mrpPaise: l.mrpPaise,
        quantity: l.quantity,
        lineTotalPaise: l.lineTotalPaise,
        discountPaise: l.discountPaise,
        available: l.available,
        isPerishable: l.isPerishable,
        maxQuantity: Math.max(0, Math.min(maxPerItem, l.stock)),
        problem,
      };
    }),
    itemCount: quote.itemCount,
    subtotalPaise: quote.subtotalPaise,
    mrpTotalPaise: quote.mrpTotalPaise,
    discountPaise: quote.discountPaise,
    discounts: quote.discounts,
    code: cart.discount_code,
    codeError: quote.codeError,
    offers: await offersInBasket(lines, new Set(quote.discounts.map((d) => d.id))),
    freeDelivery: quote.freeShipping ? { thresholdPaise: 0, remainingPaise: 0 } : threshold === null ? null : { thresholdPaise: threshold, remainingPaise: Math.max(0, threshold - goods) },
    totalPaise: goods,
  };
}

export async function getCartView(): Promise<CartView> {
  return buildCartView(await resolveCart({ create: false }));
}

export class CartError extends Error {}

/** Adds (or sets) a quantity after validating the product and stock. */
export async function changeCartItem(input: { variantId: string; quantity: number; mode: "add" | "set" }): Promise<{
  cart: CartView;
  message: string | null;
}> {
  const admin = getServiceDb();
  if (!admin) throw new CartError("The shop is not connected to its database yet.");
  if (!UUID_RE.test(input.variantId)) throw new CartError("That product could not be found.");

  const settings = await getPublicSettings();
  const maxPerItem = settings.checkout.max_quantity_per_item;

  const { data: variant } = await admin
    .from("product_variants")
    .select("id, stock, track_stock, allow_backorder, is_active, products ( status, title )")
    .eq("id", input.variantId)
    .maybeSingle();
  const product = (variant as unknown as { products: { status: string; title: string } | null } | null)?.products;
  if (!variant || !variant.is_active || product?.status !== "published") {
    throw new CartError("That product is not available.");
  }

  const cart = await resolveCart({ create: input.quantity > 0 || input.mode === "add" });
  if (!cart) throw new CartError("We couldn't open your basket. Please try again.");

  const { data: existing } = await admin
    .from("cart_items")
    .select("quantity")
    .eq("cart_id", cart.id)
    .eq("variant_id", variant.id)
    .maybeSingle();

  let desired = input.mode === "add" ? (existing?.quantity ?? 0) + input.quantity : input.quantity;
  let message: string | null = null;

  if (desired <= 0) {
    await admin.from("cart_items").delete().eq("cart_id", cart.id).eq("variant_id", variant.id);
  } else {
    const available = sellable(variant);
    if (available <= 0) throw new CartError(`${product.title} is out of stock.`);
    const cap = Math.min(maxPerItem, available);
    if (desired > cap) {
      desired = cap;
      message = cap === available ? `Only ${available} left, so that's all we could add.` : `You can buy up to ${maxPerItem} of each product per order.`;
    }
    const { error } = await admin
      .from("cart_items")
      .upsert({ cart_id: cart.id, variant_id: variant.id, quantity: desired }, { onConflict: "cart_id,variant_id" });
    if (error) {
      logError("cart.upsert", error);
      throw new CartError("We couldn't update your basket. Please try again.");
    }
  }
  await admin.from("carts").update({ updated_at: new Date().toISOString() }).eq("id", cart.id);
  return { cart: await buildCartView(cart), message };
}

/** Keeps a code with the basket. Also before there is anything in it, so an offer isn't lost while shopping. */
export async function setCartCode(code: string | null): Promise<CartRow | null> {
  const db = getServiceDb();
  const cart = await resolveCart({ create: code !== null });
  if (!db || !cart) return cart;
  const { data } = await db.from("carts").update({ discount_code: code }).eq("id", cart.id).select(CART_COLUMNS).single();
  return data ?? cart;
}

/** Adds several products at once (recipes, "buy again"). Returns how many could not be added. */
export async function addManyToCart(items: { variantId: string; quantity: number }[]): Promise<{ cart: CartView; skipped: number }> {
  let skipped = 0;
  let cart: CartView | null = null;
  for (const item of items.slice(0, 30)) {
    try {
      cart = (await changeCartItem({ ...item, mode: "add" })).cart;
    } catch (error) {
      if (!(error instanceof CartError)) throw error;
      skipped++;
    }
  }
  return { cart: cart ?? (await getCartView()), skipped };
}

/** Notes that this basket got as far as the checkout. Says nothing about who it belongs to. */
export async function markCheckoutReached() {
  const db = getServiceDb();
  const cart = await resolveCart({ create: false });
  if (db && cart) await db.from("carts").update({ stage: "checkout" }).eq("id", cart.id).eq("stage", "cart").eq("status", "active");
}

/** Remembers who is checking out, so staff can see unfinished checkouts. The reminder email needs the customer's consent. */
export async function saveCartContact(contact: { email: string; name?: string | null; phone?: string | null; consent: boolean }) {
  const db = getServiceDb();
  const cart = await resolveCart({ create: false });
  if (!db || !cart) return;
  await db
    .from("carts")
    .update({
      stage: "checkout",
      email: contact.consent ? contact.email : null,
      customer_name: contact.consent ? (contact.name ?? null) : null,
      phone: contact.consent ? (contact.phone ?? null) : null,
      recovery_consent: contact.consent,
    })
    .eq("id", cart.id);
}
