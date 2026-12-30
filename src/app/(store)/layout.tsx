import { cookies } from "next/headers";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { getSessionUser, getStaffAccess } from "@/lib/auth/session";
import { CART_COOKIE } from "@/lib/commerce/cart";
import { getDeliverTo } from "@/lib/commerce/deliver-to";
import { availablePaymentMethods } from "@/lib/commerce/payment-methods";
import type { CheckoutMethod } from "@/lib/commerce/types";
import { getCategoryTree } from "@/lib/data/catalog";
import { isPreview } from "@/lib/data/content";
import { whatsappNumber } from "@/lib/notifications/whatsapp";
import { getPublicSettings } from "@/lib/settings";
import { getWishlistIds } from "@/lib/wishlist";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { CartProvider } from "@/components/cart/cart-context";
import { OfferNote } from "@/components/cart/offers";
import { Footer } from "@/components/layout/footer";
import { Announcements, Header } from "@/components/layout/header";
import { MenuProvider, TabBar } from "@/components/layout/menu";
import { PageProgress } from "@/components/layout/page-progress";
import { OutsideStatistics, VisitCounter } from "@/components/layout/visits";
import { WishlistProvider } from "@/components/layout/wishlist";
import { ToastProvider } from "@/components/ui/toast";

const PAYMENT_NAMES: Record<CheckoutMethod, string[]> = {
  razorpay: ["UPI", "cards", "net banking"],
  phonepe: ["UPI", "cards"],
  upi_manual: ["UPI"],
  cod: ["cash on delivery"],
};

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [settings, categories, deliverTo, user, preview, wishlistIds, methods, jar] = await Promise.all([
    getPublicSettings(),
    getCategoryTree(),
    getDeliverTo(),
    getSessionUser(),
    isPreview(),
    getWishlistIds(),
    availablePaymentMethods(),
    cookies(),
  ]);
  const staff = user ? await getStaffAccess() : null;
  const closed = settings.maintenance.enabled && !staff;
  const whatsapp = settings.social.whatsapp_button ? whatsappNumber(settings.social.whatsapp_number || settings.store.whatsapp) : null;

  if (closed) {
    return (
      <main className="grid min-h-dvh place-items-center bg-ink px-6 text-center text-on-ink">
        <div className="max-w-lg">
          <h1 className="display text-5xl text-on-ink">Back soon</h1>
          <p className="mt-5 text-lg opacity-90">{settings.maintenance.message}</p>
          {settings.store.email ? (
            <a href={`mailto:${settings.store.email}`} className="mt-6 inline-block font-semibold underline underline-offset-4">
              {settings.store.email}
            </a>
          ) : null}
        </div>
      </main>
    );
  }

  return (
    <ToastProvider>
      <CartProvider hasBasket={jar.has(CART_COOKIE) || !!user}>
        <WishlistProvider initialIds={wishlistIds}>
          <MenuProvider>
            <a href="#main" className="sr-only z-[90] bg-ink px-4 py-3 font-semibold text-on-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
              Skip to the page
            </a>
            <PageProgress />
            <VisitCounter />
            {preview ? (
              <form action="/api/preview/exit" method="post" className="no-print flex items-center justify-center gap-4 bg-info px-4 py-2 text-sm font-semibold text-white">
                You are looking at unpublished changes.
                <button className="underline underline-offset-4">Leave preview</button>
              </form>
            ) : null}
            {!settings.launch.live ? (
              <p className="no-print bg-warn-wash px-4 py-2 text-center text-sm font-medium text-warn">
                This store is being set up. Orders are for testing only.
                {staff ? (
                  <Link href="/admin" className="ml-2 font-semibold underline underline-offset-4">
                    Open the setup guide
                  </Link>
                ) : null}
              </p>
            ) : null}
            {settings.announcement.enabled ? <Announcements messages={settings.announcement.messages} /> : null}
            <Header settings={settings} categories={categories} pincode={deliverTo?.pincode ?? null} signedIn={!!user} />
            <main id="main" tabIndex={-1} className="outline-none">
              {children}
            </main>
            <Footer settings={settings} payments={[...new Set(methods.flatMap((m) => PAYMENT_NAMES[m]))]} />
            <CartDrawer />
            <OfferNote />
            <TabBar />
            {whatsapp ? (
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Chat with us on WhatsApp"
                className="no-print fixed bottom-20 right-4 z-30 grid size-13 place-items-center rounded-full bg-[#1a7f4b] text-white shadow-pop hover:brightness-95 lg:bottom-6 lg:right-6"
              >
                <MessageCircle aria-hidden className="size-6" />
              </a>
            ) : null}
            <OutsideStatistics ga4Id={settings.tracking.ga4_id} metaPixelId={settings.tracking.meta_pixel_id} />
          </MenuProvider>
        </WishlistProvider>
      </CartProvider>
    </ToastProvider>
  );
}
