import type { Metadata } from "next";
import { PrintNow } from "@/components/admin/print-now";
import { BrandMark } from "@/components/layout/brand-mark";
import { addressLines, toPickAddress } from "@/lib/admin/address";
import { param, type SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import { getReadyPool } from "@/lib/db/install";
import { all, decode } from "@/lib/db/rpc/helpers";
import type { Tables } from "@/lib/db/database.types";
import { formatINR } from "@/lib/money";
import { photoUrl } from "@/lib/photos/address";
import { getAllSettings } from "@/lib/settings";
import { formatDate, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Packing slips", referrer: "no-referrer" };

/** One page per order, to pack from and put in the parcel. Shows no prices, only what the delivery person has to collect. */
export default async function PackingSlips({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("orders.read");
  const ids = param(await searchParams, "ids", 12_000)
    .split(",")
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
    .slice(0, 100);
  const settings = await getAllSettings();
  const { store } = settings;
  const pool = await getReadyPool();
  const marks = ids.map(() => "?").join(", ");
  const [orders, items] = ids.length
    ? await Promise.all([
        all(pool, `SELECT * FROM orders WHERE id IN (${marks}) ORDER BY delivery_date IS NULL, delivery_date, delivery_slot, COALESCE(placed_at, created_at)`, ids),
        all(pool, `SELECT * FROM order_items WHERE order_id IN (${marks}) ORDER BY title, variant_title`, ids),
      ])
    : [[], []];
  const lines = items.map((r) => decode<Tables<"order_items">>("order_items", r)!);

  return (
    <div className="min-h-dvh bg-[#e9e9e9] py-6 print:bg-white print:py-0">
      <PrintNow count={orders.length} />
      {orders.map((row) => {
        const o = decode<Tables<"orders">>("orders", row)!;
        const mine = lines.filter((l) => l.order_id === o.id);
        // What still has to go out; the whole order when everything was sent already (to print it again).
        const open = mine.map((l) => ({ ...l, pack: l.quantity - l.shipped_quantity })).filter((l) => l.pack > 0);
        const pack = open.length ? open : mine.map((l) => ({ ...l, pack: l.quantity }));
        const to = toPickAddress(o.shipping_address);
        const collect = o.payment_status === "cod_pending" ? o.total_paise - o.gift_card_paise : 0;
        return (
          <main key={o.id} className="mx-auto mb-6 max-w-3xl break-after-page bg-white p-6 text-sm/6 text-black last:break-after-auto print:mb-0 print:max-w-none print:p-0 sm:p-10">
            <header className="flex items-start justify-between gap-6 border-b border-black pb-5">
              <BrandMark settings={settings} />
              <div className="text-right">
                <h1 className="text-xl font-bold">{o.order_number}</h1>
                <p>{formatDate(o.placed_at ?? o.created_at)}</p>
              </div>
            </header>
            <section className="grid gap-6 py-5 sm:grid-cols-2 print:grid-cols-2">
              <div>
                <h2 className="text-xs text-[#555]">Deliver to</h2>
                {addressLines(to).map((l, i) => (
                  <p key={l} className={i === 0 ? "text-base font-bold" : undefined}>
                    {l}
                  </p>
                ))}
                <p className="font-bold">{to.phone || o.phone}</p>
              </div>
              <div>
                <h2 className="text-xs text-[#555]">Delivery</h2>
                <p>{o.shipping_method ?? "Delivery"}</p>
                {o.delivery_date ? (
                  <p className="font-bold">
                    {dayLabel(o.delivery_date)}
                    {o.delivery_slot ? `, ${o.delivery_slot}` : ""}
                  </p>
                ) : null}
                <p className="mt-2 inline-block border border-black px-2 py-1 font-bold">{collect > 0 ? `Collect ${formatINR(collect)}` : "Paid. Nothing to collect"}</p>
              </div>
            </section>
            {o.customer_note ? (
              <p className="mb-5 border-l-4 border-black pl-3">
                <span className="block text-xs text-[#555]">Note from the customer</span>
                <span className="whitespace-pre-line">{o.customer_note}</span>
              </p>
            ) : null}
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-black text-left text-xs text-[#555]">
                  <th className="w-8 py-1.5 font-normal">
                    <span className="sr-only">Packed</span>
                  </th>
                  <th className="py-1.5 font-normal" colSpan={2}>
                    Item
                  </th>
                  <th className="py-1.5 pl-3 text-right font-normal">Quantity</th>
                </tr>
              </thead>
              <tbody>
                {pack.map((l) => (
                  <tr key={l.id} className="break-inside-avoid border-b border-[#ccc]">
                    <td className="py-2 pr-3">
                      <span aria-hidden className="block size-4 border border-black" />
                    </td>
                    <td className="w-14 py-2 pr-3">
                      {/* eslint-disable-next-line @next/next/no-img-element -- printed page */}
                      {l.image_url ? <img src={photoUrl(l.image_url, 256)} alt="" className="size-11 object-contain" /> : null}
                    </td>
                    <td className="py-2">
                      <span className="font-bold">{l.title}</span>
                      <span className="block text-[#555]">{[l.variant_title, l.sku].filter(Boolean).join(", ")}</span>
                    </td>
                    <td className="py-2 pl-3 text-right text-lg font-bold">{l.pack}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <footer className="mt-5 flex flex-wrap justify-between gap-x-8 gap-y-2 text-[#555]">
              <p>{pluralize(pack.reduce((sum, l) => sum + l.pack, 0), "item")} in this parcel</p>
              <p className="text-right">
                Thank you for shopping with {store.name}.{store.phone ? ` Questions? Call or WhatsApp +91 ${store.phone}.` : store.email ? ` Questions? ${store.email}` : ""}
              </p>
            </footer>
          </main>
        );
      })}
    </div>
  );
}
