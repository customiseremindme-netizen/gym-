import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { getSessionUser } from "@/lib/auth/session";
import { getUserDb } from "@/lib/db/client";
import { whatsappNumber } from "@/lib/notifications/whatsapp";
import { ORDER_NUMBER } from "@/lib/orders/view";
import { JsonLd, webPageJsonLd } from "@/lib/seo/jsonld";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { ContactForm } from "@/components/content/contact-form";
import { PageTitle } from "@/components/content/page-title";

export const metadata: Metadata = { title: "Contact us", description: "Ask about an order, a product or anything else.", alternates: { canonical: "/contact" } };

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="border-b border-line py-4">
    <dt className="text-[0.95rem] text-muted">{label}</dt>
    <dd className="mt-0.5 text-lg text-ink">{children}</dd>
  </div>
);
const strong = "font-semibold underline-offset-4 hover:underline";

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const [{ order }, { store, social }, user, site] = await Promise.all([searchParams, getPublicSettings(), getSessionUser(), getRequestSiteUrl()]);
  const profile = user ? (await (await getUserDb())?.from("profiles").select("full_name").eq("id", user.id).maybeSingle())?.data : null;
  const whatsapp = whatsappNumber(social.whatsapp_number || store.whatsapp);
  const place = [...store.address_lines, [store.city, store.state, store.pincode].filter(Boolean).join(" ")].filter(Boolean);
  const number = typeof order === "string" && ORDER_NUMBER.test(order) ? order : "";
  return (
    <>
      <JsonLd data={webPageJsonLd({ site, path: "/contact", type: "ContactPage", name: "Contact us" })} />
      <PageTitle title="How can we help?" text={number ? `About order ${number}? Tell us what happened and we'll put it right.` : undefined} />
      <div className="wrap-site mt-8 grid gap-x-20 gap-y-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <ContactForm name={profile?.full_name ?? ""} email={user?.email ?? ""} subject={number ? `Order ${number}` : ""} />
        <div>
          <dl className="border-t border-line">
            {store.phone ? (
              <Line label="Call">
                <a href={`tel:+91${store.phone}`} className={strong}>
                  +91 {store.phone}
                </a>
              </Line>
            ) : null}
            {whatsapp ? (
              <Line label="WhatsApp">
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className={strong}>
                  +{whatsapp}
                </a>
              </Line>
            ) : null}
            {store.email ? (
              <Line label="Email">
                <a href={`mailto:${store.email}`} className={`${strong} break-all`}>
                  {store.email}
                </a>
              </Line>
            ) : null}
            {store.business_hours ? <Line label="When we answer">{store.business_hours}</Line> : null}
            {store.address_lines.length ? (
              <Line label="Where we are">
                {place.map((l) => (
                  <span key={l} className="block">
                    {l}
                  </span>
                ))}
              </Line>
            ) : null}
            <Line label="Where is my order?">
              <Link href="/track-order" className={`${strong} text-leaf`}>
                Look it up
              </Link>
            </Line>
            <Line label="Everything else">
              <Link href="/faqs" className={`${strong} text-leaf`}>
                Questions and answers
              </Link>
            </Line>
          </dl>
        </div>
      </div>
    </>
  );
}
