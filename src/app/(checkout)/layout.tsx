import { cookies } from "next/headers";
import Link from "next/link";
import { ShoppingBasket } from "lucide-react";
import { getSessionUser, getStaffAccess } from "@/lib/auth/session";
import { CART_COOKIE } from "@/lib/commerce/cart";
import { getPublicSettings } from "@/lib/settings";
import { CartProvider } from "@/components/cart/cart-context";
import { BrandMark } from "@/components/layout/brand-mark";
import { OutsideStatistics, VisitCounter } from "@/components/layout/visits";
import { ToastProvider } from "@/components/ui/toast";

/** Checkout has its own quiet frame: the logo, a way back, and nothing else to click. */
export default async function CheckoutLayout({ children }: { children: React.ReactNode }) {
  const [settings, user, jar] = await Promise.all([getPublicSettings(), getSessionUser(), cookies()]);
  const closed = settings.maintenance.enabled && !(user && (await getStaffAccess()));
  const { store } = settings;
  return (
    <ToastProvider>
      <CartProvider hasBasket={jar.has(CART_COOKIE) || !!user}>
        <VisitCounter />
        {!settings.launch.live ? <p className="bg-warn-wash px-4 py-2 text-center text-sm font-medium text-warn">This store is being set up. Orders are for testing only.</p> : null}
        <header className="border-b border-line">
          <div className="wrap-site flex h-17 items-center justify-between gap-6 lg:h-20">
            <Link href="/" aria-label={`${store.name}, home`} className="min-w-0">
              <BrandMark settings={settings} />
            </Link>
            <Link href="/cart" className="inline-flex min-h-11 shrink-0 items-center gap-2 font-semibold text-ink underline-offset-4 hover:underline">
              <ShoppingBasket aria-hidden className="size-5" /> Back to basket
            </Link>
          </div>
        </header>
        <main id="main" className="wrap-site pb-16 pt-6 lg:pb-24 lg:pt-10">
          {closed ? <p className="py-20 text-center text-lg">{settings.maintenance.message}</p> : children}
        </main>
        <footer className="border-t border-line">
          <div className="wrap-site flex flex-wrap items-center gap-x-6 gap-y-2 py-5 text-sm text-muted">
            <span className="mr-auto">
              © {new Date().getFullYear()} {store.name}
            </span>
            {store.phone ? (
              <a href={`tel:+91${store.phone}`} className="py-1 hover:text-ink hover:underline">
                Call {store.phone}
              </a>
            ) : null}
            <Link href="/contact" className="py-1 hover:text-ink hover:underline">
              Contact us
            </Link>
          </div>
        </footer>
        <OutsideStatistics ga4Id={settings.tracking.ga4_id} metaPixelId={settings.tracking.meta_pixel_id} />
      </CartProvider>
    </ToastProvider>
  );
}
