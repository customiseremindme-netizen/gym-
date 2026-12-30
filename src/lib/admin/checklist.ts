import "server-only";
import { isShopAddress, visibleSender } from "@/lib/email/sender";
import { getEmailEnv, getPhonePeEnv, getRazorpayEnv } from "@/lib/env";
import { getAllSettings } from "@/lib/settings";
import { PLACEHOLDER_NAME } from "@/lib/settings/schema";
import { requireServiceDb } from "@/lib/db/client";
import { hourlyJob } from "@/lib/jobs";

export type ChecklistItem = {
  id: string;
  label: string;
  done: boolean;
  detail: string;
  href: string;
  action: string;
  /** Must be done before the store opens. */
  required: boolean;
};

/** The setup guide on the dashboard's home page (all worked out from the store's real data). */
export async function getLaunchChecklist(): Promise<ChecklistItem[]> {
  const db = requireServiceDb();
  const settings = await getAllSettings();
  const [own, demo, zones, policies, stock, job] = await Promise.all([
    db.from("products").select("id", { count: "exact", head: true }).eq("status", "published").eq("is_demo", false),
    db.from("products").select("id", { count: "exact", head: true }).eq("is_demo", true),
    db.from("shipping_zones").select("id", { count: "exact", head: true }).eq("is_active", true),
    db.from("cms_pages").select("id", { count: "exact", head: true }).eq("kind", "policy").eq("state", "published").eq("requires_owner_review", true),
    db.from("products").select("id, gst_rate").eq("status", "published"),
    hourlyJob(),
  ]);
  const ownCount = own.count ?? 0;
  const demoCount = demo.count ?? 0;
  const toReview = policies.count ?? 0;
  const { store, checkout, tax, brand } = settings;

  const razorpay = getRazorpayEnv();
  const phonepe = getPhonePeEnv();
  const online = (checkout.online_payments_enabled && razorpay) || (checkout.phonepe_enabled && phonepe) || (checkout.upi_enabled && checkout.upi_id);
  const testMode = (razorpay && razorpay.mode === "test") || (phonepe && phonepe.mode !== "production");

  const email = getEmailEnv();
  const sender = email ? visibleSender(email) : null;
  const sendsAsShop = !!sender && isShopAddress(sender, settings);

  const items: ChecklistItem[] = [
    {
      id: "name",
      label: "Name your store",
      done: store.name !== PLACEHOLDER_NAME && !!store.email && !!store.phone,
      detail: "Your brand name, email and phone number. They appear on the website, invoices and emails.",
      href: "/admin/settings/general",
      action: "Add store details",
      required: true,
    },
    {
      id: "brand",
      label: "Add your logo and colours",
      done: !!brand.logo_url,
      detail: "Until you upload a logo, the website shows your store name as text.",
      href: "/admin/settings/brand",
      action: "Set up brand",
      required: false,
    },
    {
      id: "products",
      label: "Add your products",
      done: ownCount > 0,
      detail: demoCount ? `${demoCount} sample products are in the store so you can see how it looks. Edit them or remove them in one go.` : "Add a product with its photos, packs and prices.",
      href: "/admin/products",
      action: "Go to products",
      required: true,
    },
    {
      id: "shipping",
      label: "Check your delivery areas and rates",
      done: (zones.count ?? 0) > 0 && !!settings.shipping.origin_pincode,
      detail: "The rates in the store are examples. Set what you really charge, and the PIN code you ship from.",
      href: "/admin/settings/shipping",
      action: "Set delivery rates",
      required: true,
    },
    {
      id: "payments",
      label: "Set up payments",
      done: !!online && !testMode,
      detail: online
        ? testMode
          ? "Connected in test mode. Switch to live keys before you open."
          : "Customers can pay online."
        : checkout.cod_enabled
          ? "Cash on delivery works now. Connect Razorpay, PhonePe or your UPI ID to take payments online."
          : "Customers can't pay yet. Connect a payment method.",
      href: "/admin/settings/payments",
      action: "Set up payments",
      required: false,
    },
    {
      id: "email",
      label: sender ? "Send emails from your store's address" : "Connect order emails",
      done: sendsAsShop,
      detail: !sender
        ? "Customers get no order emails until you connect a mailbox."
        : sendsAsShop
          ? `Customers see emails from ${sender}.`
          : `Emails go out from ${sender}, which isn't one of the addresses in your settings.`,
      href: "/admin/settings/integrations",
      action: "Connect email",
      required: true,
    },
    {
      id: "policies",
      label: "Read and approve your policies",
      done: toReview === 0,
      detail: toReview ? `${toReview} policy ${toReview === 1 ? "page is" : "pages are"} a starting draft. Make sure they match how you really work.` : "All policies are approved.",
      href: "/admin/content/pages",
      action: "Review policies",
      required: true,
    },
    {
      id: "cron",
      label: "Switch on the hourly job",
      done: job.working,
      detail: "Once an hour it frees stock from unpaid orders, sends basket reminders and tells people when something is back. You add one line in Hostinger.",
      href: "/admin/settings/integrations",
      action: "See how",
      required: false,
    },
  ];
  if (tax.gst_registered) {
    items.push({
      id: "gst",
      label: "Complete your GST details",
      done: !!tax.gstin && (stock.data ?? []).every((p) => p.gst_rate !== null),
      detail: "Your GSTIN, and a GST rate and HSN code for every product. Ask your accountant.",
      href: "/admin/settings/taxes",
      action: "Add GST details",
      required: true,
    });
  }
  return items;
}
