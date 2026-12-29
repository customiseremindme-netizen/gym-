import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { quoteCheckoutAction } from "@/app/actions/checkout";
import { getSessionUser } from "@/lib/auth/session";
import { getDeliverTo } from "@/lib/commerce/deliver-to";
import { deliveryDays } from "@/lib/commerce/delivery-slots";
import { availablePaymentMethods } from "@/lib/commerce/payment-methods";
import { getUserDb } from "@/lib/db/client";
import { getWhatsAppEnv } from "@/lib/env";
import { getAllSettings } from "@/lib/settings";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import type { SavedAddress } from "@/components/checkout/address-fields";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

async function customerDetails(userId: string) {
  const db = await getUserDb();
  if (!db) return { name: "", phone: "", addresses: [] as SavedAddress[] };
  const [{ data: profile }, { data: addresses }] = await Promise.all([
    db.from("profiles").select("full_name, phone").eq("id", userId).maybeSingle(),
    db.from("addresses").select("id, label, full_name, phone, line1, line2, landmark, city, state, pincode, is_default").eq("user_id", userId).order("is_default", { ascending: false }).order("created_at", { ascending: false }).limit(8),
  ]);
  return { name: profile?.full_name ?? "", phone: profile?.phone ?? "", addresses: (addresses ?? []) as SavedAddress[] };
}

export default async function CheckoutPage() {
  const [user, settings, deliverTo] = await Promise.all([getSessionUser(), getAllSettings(), getDeliverTo()]);
  if (!user && !settings.checkout.guest_checkout_enabled) redirect("/login?next=/checkout");
  const [methods, customer] = await Promise.all([availablePaymentMethods(settings), user ? customerDetails(user.id) : null]);
  const main = customer?.addresses[0];
  const place = main ?? { pincode: deliverTo?.pincode ?? "", state: deliverTo?.state ?? "" };
  const firstQuote = await quoteCheckoutAction({ pincode: place.pincode, state: place.state, paymentMethod: methods[0] ?? "cod" }).catch(() => null);

  return (
    <>
      <h1 className="display mb-6 text-[2.4rem] lg:mb-9 lg:text-5xl">Checkout</h1>
      <CheckoutForm
        signedIn={!!user}
        email={user?.email ?? ""}
        start={{ full_name: customer?.name ?? "", phone: customer?.phone ?? "", pincode: deliverTo?.pincode ?? "", state: deliverTo?.state ?? "" }}
        addresses={customer?.addresses ?? []}
        methods={methods}
        days={deliveryDays(settings.delivery, new Date())}
        slots={settings.delivery.slots}
        offerReminder={settings.abandoned.enabled}
        offerWhatsApp={settings.notifications.whatsapp_enabled && !!getWhatsAppEnv()}
        offerNews={settings.newsletter.enabled ? settings.newsletter.consent_text : null}
        firstQuote={firstQuote}
      />
    </>
  );
}
