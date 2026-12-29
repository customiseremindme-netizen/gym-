/** Whole order journeys against a real database: stock, offers, gift cards, payments, parcels, returns, refunds. */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { installSchema } from "@/lib/db/install";
import { count, emptyDatabase, rows, url } from "./test-db";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => undefined, revalidatePath: () => undefined }));

const { requireServiceDb } = await import("@/lib/db/client");
const { quoteLines } = await import("@/lib/commerce/checkout");
const { changeCartItem, getCartView, loadCartLines, resolveCart, setCartCode } = await import("@/lib/commerce/cart");
const { newGiftCardCode, findGiftCard } = await import("@/lib/commerce/gift-cards");

const CHENNAI = { pincode: "600028", state: "Tamil Nadu" };
const ADDRESS = { full_name: "Asha Test", phone: "9876543210", line1: "1 Test Street", city: "Chennai", state: "Tamil Nadu", pincode: "600028", country: "India" };

describe.skipIf(!url)("orders", () => {
  let pool: Pool;
  const db = () => requireServiceDb();

  beforeAll(async () => {
    pool = await emptyDatabase();
    await installSchema(pool);
  });
  afterAll(() => pool?.end());

  const variant = async (sku: string) => (await rows<{ id: string; stock: number; price_paise: number }>(pool, "SELECT id, stock, price_paise FROM product_variants WHERE sku = ?", [sku]))[0]!;
  const skus = async (slug: string) => (await rows<{ sku: string }>(pool, "SELECT v.sku FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.slug = ? ORDER BY v.sort_order", [slug])).map((r) => r.sku);
  const order = async (id: string) => (await rows<Record<string, unknown>>(pool, "SELECT * FROM orders WHERE id = ?", [id]))[0]!;

  /** Fills a new basket and places the order the way checkout does. */
  async function checkout(items: [string, number][], options: { method?: "cod" | "razorpay" | "upi_manual"; code?: string; email?: string; card?: string } = {}) {
    jar.clear();
    for (const [sku, quantity] of items) await changeCartItem({ variantId: (await variant(sku)).id, quantity, mode: "add" });
    if (options.code) await setCartCode(options.code);
    const cart = (await resolveCart({ create: false }))!;
    const email = options.email ?? "asha@example.com";
    const card = options.card ? await findGiftCard(options.card) : null;
    const quote = await quoteLines({
      lines: await loadCartLines(cart.id),
      code: cart.discount_code,
      destination: CHENNAI,
      paymentMethod: options.method ?? "cod",
      giftCard: card && "card" in card ? card.card : null,
      email,
    });
    const place = () =>
      db().rpc("create_order", {
        p_order: {
          cart_id: cart.id,
          email,
          phone: ADDRESS.phone,
          customer_name: ADDRESS.full_name,
          shipping_address: ADDRESS,
          payment_method: options.method ?? "cod",
          subtotal_paise: quote.subtotalPaise,
          discount_paise: quote.discountPaise,
          shipping_paise: quote.shippingPaise,
          cod_fee_paise: quote.codFeePaise,
          tax_paise: quote.taxPaise,
          total_paise: quote.totalPaise,
          discounts: quote.discounts.map((d) => ({ id: d.id, title: d.title, code: d.code, type: d.type, amount_paise: d.amountPaise })),
          discount_code: quote.discounts.find((d) => d.code)?.code ?? "",
          gift_card_id: quote.giftCard?.id ?? "",
          gift_card_paise: quote.giftCard?.usedPaise ?? 0,
          access_token_hash: "a".repeat(64),
          terms_accepted: true,
        },
        p_items: quote.lines.map((l) => ({ variant_id: l.variantId, quantity: l.quantity, unit_price_paise: l.unitPricePaise, discount_paise: l.discountPaise })),
      });
    return { quote, place, cartId: cart.id };
  }

  it("cash on delivery: takes stock, empties the basket and starts numbering at 1001", async () => {
    const [sku] = await skus("unpolished-toor-dal");
    const before = (await variant(sku!)).stock;
    const { place, quote } = await checkout([[sku!, 2]]);
    expect(quote).toMatchObject({ canCheckout: true, codAvailable: true, errors: [] });
    const { data, error } = await place();
    expect(error).toBeNull();
    expect(data).toMatchObject({ order_number: "ORD-1001", status: "placed", payment_method: "cod", due_paise: quote.totalPaise });
    expect((await variant(sku!)).stock).toBe(before - 2);
    expect((await getCartView()).lines).toEqual([]);
    expect(await order(data!.order_id)).toMatchObject({ payment_status: "cod_pending", fulfillment_status: "unfulfilled" });
  });

  it("delivery is charged below the free-delivery value and free above it", async () => {
    const [small] = await skus("cumin-seeds");
    const a = await checkout([[small!, 1]]);
    expect(a.quote.shippingPaise).toBe(3000);
    const [big] = await skus("cow-ghee");
    const b = await checkout([[big!, 3]]);
    expect(b.quote.subtotalPaise).toBeGreaterThan(49900);
    expect(b.quote.shippingPaise).toBe(0);
  });

  it("fresh items can't go outside the fresh delivery area", async () => {
    const [sku] = await skus("country-tomatoes");
    jar.clear();
    await changeCartItem({ variantId: (await variant(sku!)).id, quantity: 1, mode: "add" });
    const lines = await loadCartLines((await resolveCart({ create: false }))!.id);
    const near = await quoteLines({ lines, code: null, destination: CHENNAI, paymentMethod: "cod" });
    const far = await quoteLines({ lines, code: null, destination: { pincode: "110001", state: "Delhi" }, paymentMethod: "cod" });
    expect(near.canCheckout).toBe(true);
    expect(near.shipping).toMatchObject({ slotsOffered: true });
    expect(far.canCheckout).toBe(false);
    expect(far.errors[0]).toMatch(/tomato/i);
  });

  it("two buyers can't both get the last pack", async () => {
    const [sku] = await skus("wild-forest-honey");
    await pool.query("UPDATE product_variants SET stock = 1 WHERE sku = ?", [sku]);
    const a = await checkout([[sku!, 1]], { email: "a@example.com" });
    const b = await checkout([[sku!, 1]], { email: "b@example.com" });
    const results = await Promise.all([a.place(), b.place()]);
    expect(results.filter((r) => !r.error).length).toBe(1);
    expect(results.find((r) => r.error)!.error!.message).toContain("INSUFFICIENT_STOCK");
    expect((await variant(sku!)).stock).toBe(0);
  });

  it("refuses an order whose price or total was tampered with", async () => {
    const [sku] = await skus("foxtail-millet");
    const { quote, cartId } = await checkout([[sku!, 1]]);
    const line = quote.lines[0]!;
    const base = { cart_id: cartId, email: "x@example.com", phone: "9876543210", customer_name: "X Y", shipping_address: ADDRESS, payment_method: "cod", access_token_hash: "b".repeat(64), shipping_paise: 0 };
    const cheap = await db().rpc("create_order", { p_order: { ...base, subtotal_paise: 100, total_paise: 100 }, p_items: [{ variant_id: line.variantId, quantity: 1, unit_price_paise: 100 }] });
    expect(cheap.error!.message).toContain("PRICE_CHANGED");
    const wrongTotal = await db().rpc("create_order", {
      p_order: { ...base, subtotal_paise: line.unitPricePaise, total_paise: 100 },
      p_items: [{ variant_id: line.variantId, quantity: 1, unit_price_paise: line.unitPricePaise }],
    });
    expect(wrongTotal.error!.message).toContain("TOTAL_MISMATCH");
  });

  it("online payment: confirmed once, however often the provider tells us", async () => {
    const [sku] = await skus("sambar-powder");
    const { place, quote } = await checkout([[sku!, 3]], { method: "razorpay" });
    const { data } = await place();
    expect(data).toMatchObject({ status: "pending_payment" });
    await db().rpc("attach_provider_order", { p_order_id: data!.order_id, p_provider_order_id: "order_T1", p_amount_paise: quote.totalPaise });
    const pay = (amount = quote.totalPaise, id = "pay_T1") =>
      db().rpc("mark_order_paid", { p_order_id: data!.order_id, p_provider: "razorpay", p_provider_order_id: "order_T1", p_provider_payment_id: id, p_amount_paise: amount, p_method: "upi", p_payment_status: "captured", p_raw: {} });
    expect((await pay(100, "pay_wrong")).data).toBe("amount_mismatch");
    const results = await Promise.all([pay(), pay(), pay()]);
    expect(results.map((r) => r.data).sort()).toEqual(["already_paid", "already_paid", "paid"]);
    expect(await order(data!.order_id)).toMatchObject({ status: "placed", payment_status: "paid" });
    expect(await count(pool, "payments", "provider_payment_id = 'pay_T1'")).toBe(1);
  });

  it("an unpaid order gives its stock back once, and a late payment takes it again", async () => {
    const [sku] = await skus("garam-masala");
    const before = (await variant(sku!)).stock;
    const { place, quote } = await checkout([[sku!, 2]], { method: "razorpay" });
    const { data } = await place();
    expect((await variant(sku!)).stock).toBe(before - 2);
    const release = () => db().rpc("release_order", { p_order_id: data!.order_id, p_new_status: "expired", p_reason: "late" });
    expect((await Promise.all([release(), release()])).map((r) => r.data).sort()).toEqual([false, true]);
    expect((await variant(sku!)).stock).toBe(before);
    const late = await db().rpc("mark_order_paid", { p_order_id: data!.order_id, p_provider: "razorpay", p_provider_order_id: "order_T2", p_provider_payment_id: "pay_T2", p_amount_paise: quote.totalPaise, p_method: "card", p_payment_status: "captured", p_raw: {} });
    expect(late.data).toBe("paid");
    expect((await variant(sku!)).stock).toBe(before - 2);
  });

  it("a code works once per customer, on the first order only", async () => {
    await pool.query("UPDATE discounts SET is_active = 1 WHERE code = 'WELCOME10'");
    const [sku] = await skus("cow-ghee");
    const first = await checkout([[sku!, 2]], { code: "WELCOME10", email: "new@example.com" });
    expect(first.quote.discountPaise).toBeGreaterThan(0);
    expect(first.quote.lines.reduce((s, l) => s + l.discountPaise, 0)).toBe(first.quote.discountPaise);
    // Two checkouts opened at the same time with the same code
    const second = await checkout([[sku!, 2]], { code: "WELCOME10", email: "new@example.com" });
    const results = await Promise.all([first.place(), second.place()]);
    expect(results.filter((r) => !r.error).length).toBe(1);
    expect(results.find((r) => r.error)!.error!.message).toMatch(/DISCOUNT_(CUSTOMER_LIMIT|FIRST_ORDER_ONLY)/);
    const third = await checkout([[sku!, 2]], { code: "WELCOME10", email: "new@example.com" });
    expect(third.quote.discountPaise).toBe(0);
    expect(third.quote.codeError).toBeTruthy();
  });

  it("a gift card pays part of one order and all of the next", async () => {
    const card = newGiftCardCode();
    const issued = await db().rpc("issue_gift_card", { p_card: { code_hash: card.hash, last4: card.last4, initial_paise: 60000 } });
    expect(issued.error).toBeNull();
    const [ghee] = await skus("cow-ghee");
    const [salt] = await skus("cumin-seeds");
    const part = await checkout([[salt!, 1]], { card: card.code });
    expect(part.quote.duePaise).toBe(0);
    const paid = await part.place();
    expect(paid.data).toMatchObject({ status: "placed", payment_method: "gift_card", due_paise: 0 });
    const rest = 60000 - part.quote.totalPaise;
    const big = await checkout([[ghee!, 3]], { card: card.code });
    expect(big.quote.giftCard!.usedPaise).toBe(rest);
    const cod = await big.place();
    expect(cod.data).toMatchObject({ status: "placed", payment_method: "cod", due_paise: big.quote.totalPaise - rest });
    expect(await count(pool, "gift_cards", "balance_paise = 0")).toBe(1);

    // Cancelling gives the card money and the stock back.
    const stock = (await variant(ghee!)).stock;
    const cancelled = await db().rpc("admin_cancel_order", { p_order_id: cod.data!.order_id, p_reason: "Customer asked", p_restock: true });
    expect(cancelled.data).toBe("cancelled");
    expect((await variant(ghee!)).stock).toBe(stock + 3);
    expect(await count(pool, "gift_cards", "balance_paise = ?", [rest])).toBe(1);
  });

  it("two parcels, a return and refunds", async () => {
    const [dal] = await skus("yellow-moong-dal");
    const [soap] = await skus("neem-tulsi-soap");
    const { place, quote } = await checkout([[dal!, 2], [soap!, 1]], { method: "razorpay" });
    const id = (await place()).data!.order_id;
    const items = await rows<{ id: string; sku: string }>(pool, "SELECT id, sku FROM order_items WHERE order_id = ?", [id]);
    const line = (sku: string) => items.find((i) => i.sku === sku)!.id;
    const ship = (list: { order_item_id: string; quantity: number }[], n: string) => db().rpc("create_shipment", { p_order_id: id, p_items: list, p_shipment: { carrier: "DTDC", tracking_number: n } });
    expect((await ship([{ order_item_id: line(dal!), quantity: 1 }], "A1")).error!.message).toContain("ORDER_NOT_PLACED");
    await db().rpc("mark_order_paid", { p_order_id: id, p_provider: "razorpay", p_provider_order_id: "order_T3", p_provider_payment_id: "pay_T3", p_amount_paise: quote.totalPaise, p_method: "upi", p_payment_status: "captured", p_raw: {} });
    expect((await ship([{ order_item_id: line(dal!), quantity: 3 }], "A1")).error!.message).toContain("SHIP_TOO_MANY");
    expect((await ship([{ order_item_id: line(dal!), quantity: 2 }], "A1")).data).toMatchObject({ fulfillment_status: "partially_shipped" });
    const last = await ship([{ order_item_id: line(soap!), quantity: 1 }], "A2");
    expect(last.data).toMatchObject({ fulfillment_status: "shipped" });
    await db().rpc("cancel_shipment", { p_shipment_id: last.data!.shipment_id });
    expect(await order(id)).toMatchObject({ fulfillment_status: "partially_shipped" });
    await db().rpc("set_fulfillment_status", { p_order_id: id, p_status: "delivered", p_message: "", p_customer_visible: true });
    expect(await order(id)).toMatchObject({ fulfillment_status: "delivered" });

    const { data: request, error } = await db().from("return_requests").insert({ order_id: id, reason: "damaged", items: [{ order_item_id: line(dal!), quantity: 1 }], preferred: "refund" }).select("id").single();
    expect(error).toBeNull();
    const stock = (await variant(dal!)).stock;
    expect((await db().rpc("receive_return", { p_return_id: request!.id, p_items: [{ order_item_id: line(dal!), quantity: 1, restock: true }] })).data).toBe(id);
    expect((await variant(dal!)).stock).toBe(stock + 1);
    expect((await db().rpc("receive_return", { p_return_id: request!.id, p_items: [{ order_item_id: line(dal!), quantity: 1 }] })).error!.message).toContain("RETURN_CLOSED");

    const price = (await variant(dal!)).price_paise;
    const refund = (amount: number, ref: string) => db().rpc("record_refund", { p_order_id: id, p_amount_paise: amount, p_provider: "razorpay", p_provider_refund_id: ref, p_status: "processed", p_reason: "Damaged", p_return_id: request!.id });
    const [one, again] = await Promise.all([refund(price, "rfnd_1"), refund(price, "rfnd_1")]);
    expect(one.data ?? again.data).toBeTruthy();
    expect(await count(pool, "refunds", "order_id = ?", [id])).toBe(1);
    expect(await order(id)).toMatchObject({ payment_status: "partially_refunded", refunded_paise: price });
    expect((await refund(quote.totalPaise, "rfnd_2")).error!.message).toMatch(/REFUND_EXCEEDS/);
    const credit = newGiftCardCode();
    const left = quote.totalPaise - price;
    const store = await db().rpc("record_refund", { p_order_id: id, p_amount_paise: left, p_provider: "store_credit", p_status: "processed", p_reason: "Goodwill", p_gift_card: { code_hash: credit.hash, last4: credit.last4 } });
    expect(store.error).toBeNull();
    expect(await order(id)).toMatchObject({ payment_status: "refunded" });
    expect(await findGiftCard(credit.code)).toMatchObject({ card: { balancePaise: left } });
  });

  it("stock history always adds up to the stock on the shelf", async () => {
    const wrong = await rows(
      pool,
      `SELECT v.sku, v.stock, m.stock_after FROM product_variants v
         JOIN inventory_movements m ON m.variant_id = v.id
         JOIN (SELECT variant_id, MAX(id) AS id FROM inventory_movements GROUP BY variant_id) last ON last.id = m.id
        WHERE v.stock <> m.stock_after`,
    );
    expect(wrong).toEqual([]);
  });

  it("the owner's reports count the money that came in", async () => {
    const range = { p_from: "2020-01-01T00:00:00Z", p_to: "2100-01-01T00:00:00Z" };
    const { data: summary, error } = await db().rpc("report_summary", range);
    expect(error).toBeNull();
    const total = async (where: string) => Number((await rows<{ s: string | null }>(pool, `SELECT SUM(total_paise) AS s FROM orders WHERE ${where}`))[0]!.s ?? 0);
    expect(summary).toMatchObject({
      gross_sales_paise: await total("status = 'placed'"),
      received_paise: await total("paid_at IS NOT NULL AND payment_status IN ('paid','partially_refunded','refunded','cod_collected')"),
    });
    for (const [name, args] of [
      ["report_daily_sales", range],
      ["report_product_sales", range],
      ["report_category_sales", range],
      ["report_customer_mix", range],
      ["report_discount_usage", range],
      ["report_stock_value", {}],
      ["report_live", {}],
      ["report_hours", { p_day: "2026-01-15" }],
      ["report_visits", { p_from_day: "2020-01-01", p_to_day: "2100-01-01" }],
      ["catalog_signals", {}],
      ["admin_customers", { p_search: "", p_limit: 20, p_offset: 0 }],
      ...["payment_method", "state", "city", "pincode"].map((p_by) => ["report_breakdown", { ...range, p_by }] as const),
    ] as const) {
      const result = await db().rpc(name as "report_live", args as never);
      expect([name, result.error?.message ?? null]).toEqual([name, null]);
    }
    const { data: customers } = await db().rpc("admin_customers", { p_search: "new@", p_limit: 5, p_offset: 0 });
    expect(customers).toMatchObject([{ email: "new@example.com", tags: [], orders_count: 1 }]);
  });
});
