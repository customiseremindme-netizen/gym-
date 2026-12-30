import type { Metadata } from "next";
import { NewOrder, type NewOrderStart } from "@/components/admin/orders/new-order";
import { Page } from "@/components/admin/ui/page";
import { toPickAddress } from "@/lib/admin/address";
import { knownOrderTags } from "@/lib/admin/orders";
import { param, type SearchParams } from "@/lib/admin/params";
import { pick } from "@/lib/admin/pick";
import { requireStaffPage } from "@/lib/auth/session";
import { deliveryDays } from "@/lib/commerce/delivery-slots";
import { availablePaymentMethods } from "@/lib/commerce/payment-methods";
import { getServiceDb } from "@/lib/db/client";
import { hasEmail } from "@/lib/orders/contact";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Create order" };

/** What the form starts with: a copy of another order, a known customer, or a wholesale enquiry. */
async function startFrom(params: SearchParams): Promise<NewOrderStart | null> {
  const from = param(params, "from", 36);
  const customer = param(params, "customer", 254);
  if (/^[0-9a-f-]{36}$/i.test(from)) {
    const { data } = await getServiceDb()!.from("orders").select("email, shipping_address, billing_address, tags, order_items ( variant_id, quantity, created_at )").eq("id", from).maybeSingle();
    if (!data) return null;
    const lines = (data.order_items ?? []).filter((i) => i.variant_id).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const packs = await pick("variants", { ids: lines.map((l) => l.variant_id!) });
    const shipping = toPickAddress(data.shipping_address);
    const billing = toPickAddress(data.billing_address);
    return {
      items: packs.map((info) => ({ info, quantity: lines.find((l) => l.variant_id === info.id)?.quantity ?? 1 })),
      email: hasEmail(data.email) ? data.email : "",
      shipping,
      billing: data.billing_address && JSON.stringify(billing) !== JSON.stringify(shipping) ? billing : null,
      tags: (data.tags as string[] | null) ?? [],
    };
  }
  const enquiry = param(params, "enquiry", 36);
  if (/^[0-9a-f-]{36}$/i.test(enquiry)) {
    const { data: e } = await getServiceDb()!.from("b2b_enquiries").select("business_name, contact_name, email, phone, city, state").eq("id", enquiry).maybeSingle();
    if (!e) return null;
    return { items: [], email: e.email, shipping: { ...toPickAddress(null), full_name: e.contact_name, phone: e.phone, line1: e.business_name, city: e.city, state: e.state }, billing: null, tags: ["Wholesale"] };
  }
  if (customer) {
    const [found] = await pick("customers", { ids: [customer] });
    if (!found?.customer) return null;
    const c = found.customer;
    return { items: [], email: c.email, shipping: c.address ?? { ...toPickAddress(null), full_name: c.name, phone: c.phone }, billing: null, tags: [] };
  }
  return null;
}

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("orders.write");
  const [params, settings] = await Promise.all([searchParams, getAllSettings()]);
  const [start, methods, tags] = await Promise.all([startFrom(params), availablePaymentMethods(settings), knownOrderTags()]);
  const { store, checkout, delivery } = settings;
  return (
    <Page title="Create order" back={{ href: "/admin/orders", label: "orders" }}>
      <NewOrder
        start={start}
        methods={methods}
        storeName={store.name}
        pickup={store.address_lines.length && store.pincode && store.state ? { line1: store.address_lines[0]!, line2: store.address_lines.slice(1).join(", "), city: store.city, state: store.state, pincode: store.pincode } : null}
        codFeePaise={checkout.cod_fee_paise}
        slots={delivery.slots}
        days={deliveryDays(delivery, new Date())}
        knownTags={tags}
      />
    </Page>
  );
}
