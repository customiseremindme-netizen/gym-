import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicSettings } from "@/lib/settings";
import { whatsappNumber } from "@/lib/notifications/whatsapp";
import { BrandMark } from "./brand-mark";

/** The edge of the field: a row of plants along the top of the footer. */
function FieldEdge() {
  return (
    <svg aria-hidden className="block h-7 w-full text-ink" preserveAspectRatio="xMidYMax slice">
      <defs>
        <pattern id="field-edge" width="42" height="28" patternUnits="userSpaceOnUse">
          <path
            d="M10 28V9M10 16c0-5-3-8-9-8 0 5 3 8 9 8ZM10 13c0-5 3-9 9-9 0 5-3 9-9 9ZM31 28V13M31 20c0-4-3-7-8-7 0 4 3 7 8 7ZM31 18c0-5 3-8 9-8 0 5-3 8-9 8Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path d="M0 27h42" stroke="currentColor" strokeWidth="3" />
        </pattern>
      </defs>
      <rect width="100%" height="28" fill="url(#field-edge)" />
    </svg>
  );
}

export function Footer({ settings, payments, children }: { settings: PublicSettings; /** Ways to pay that are switched on right now. */ payments: string[]; children?: ReactNode }) {
  const { store, social, footer, navigation, tax } = settings;
  const wa = whatsappNumber(social.whatsapp_number || store.whatsapp);
  // The state alone (needed for GST) is not an address.
  const address = store.address_lines.length || store.city ? [...store.address_lines, [store.city, store.state, store.pincode].filter(Boolean).join(" ")].filter(Boolean) : [];
  const socials = [
    ["Instagram", social.instagram_url],
    ["Facebook", social.facebook_url],
    ["YouTube", social.youtube_url],
  ].filter((s): s is [string, string] => !!s[1]);
  return (
    <footer className="no-print mt-20">
      <FieldEdge />
      <div className="bg-ink pb-24 pt-12 text-on-ink lg:pb-10">
        <div className="wrap-site grid gap-10 lg:grid-cols-[1.4fr_2fr] lg:gap-16">
          <div className="max-w-md">
            <BrandMark settings={settings} onDark />
            <p className="mt-4 opacity-85">{footer.blurb || store.tagline}</p>
            <address className="mt-6 space-y-1.5 not-italic">
              {store.phone ? (
                <a href={`tel:+91${store.phone.replace(/\D/g, "").slice(-10)}`} className="block w-fit py-0.5 font-semibold underline-offset-4 hover:underline">
                  +91 {store.phone}
                </a>
              ) : null}
              {store.email ? (
                <a href={`mailto:${store.email}`} className="block w-fit py-0.5 font-semibold underline-offset-4 hover:underline">
                  {store.email}
                </a>
              ) : null}
              {wa ? (
                <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="block w-fit py-0.5 font-semibold underline-offset-4 hover:underline">
                  Chat on WhatsApp
                </a>
              ) : null}
              {store.business_hours ? <span className="block opacity-85">{store.business_hours}</span> : null}
              {address.length ? <span className="block pt-2 opacity-85">{address.join(", ")}</span> : null}
            </address>
            {socials.length ? (
              <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-1">
                {socials.map(([label, href]) => (
                  <li key={label}>
                    <a href={href} target="_blank" rel="noopener noreferrer" className="block py-1 font-semibold underline decoration-accent decoration-2 underline-offset-4 hover:decoration-on-ink">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-3">
            {navigation.footer.map((group) => (
              <div key={group.title}>
                <h2 className="display-md text-xl text-on-ink">{group.title}</h2>
                <ul className="mt-2">
                  {group.links.map((l) => (
                    <li key={l.href + l.label}>
                      <Link href={l.href} className="block w-fit py-1.5 opacity-90 underline-offset-4 hover:underline hover:opacity-100">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="wrap-site mt-12">
          <div className="flex flex-col gap-3 border-t border-on-ink/20 pt-6 text-sm opacity-85 lg:flex-row lg:items-center lg:justify-between">
            <p>
              © {new Date().getFullYear()} {store.legal_name || store.name}.{footer.note ? ` ${footer.note}` : ""}
            </p>
            <ul className="flex flex-wrap gap-x-5 gap-y-1">
              {payments.length ? <li>Pay with {payments.join(", ")}</li> : null}
              {store.fssai_license ? <li>FSSAI licence {store.fssai_license}</li> : null}
              {tax.gst_registered && tax.gstin ? <li>GSTIN {tax.gstin}</li> : null}
            </ul>
          </div>
        </div>
        {children}
      </div>
    </footer>
  );
}
