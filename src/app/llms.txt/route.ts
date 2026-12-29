import { fillStoreTokens } from "@/lib/cms/tokens";
import { loadActiveZones } from "@/lib/commerce/checkout";
import { availablePaymentMethods } from "@/lib/commerce/payment-methods";
import type { CheckoutMethod } from "@/lib/commerce/types";
import { getCatalog, getCategoryTree } from "@/lib/data/catalog";
import { getFaqs, listCmsPages } from "@/lib/data/content";
import { formatINR } from "@/lib/money";
import { getPublicSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { plainText } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PAY: Record<CheckoutMethod, string> = { razorpay: "online (UPI, cards, net banking, wallets)", phonepe: "PhonePe", upi_manual: "UPI", cod: "cash on delivery where offered" };

/** /llms.txt: the store in plain text for AI assistants, made from its own live data and nothing else. */
export async function GET() {
  const settings = await getPublicSettings();
  if (!settings.launch.live || !settings.seo.allow_indexing) return new Response("Not found", { status: 404 });
  const [site, categories, products, faqs, policies, methods, zones] = await Promise.all([getRequestSiteUrl(), getCategoryTree(), getCatalog(), getFaqs(), listCmsPages("policy"), availablePaymentMethods(), loadActiveZones()]);
  const { store } = settings;
  const out = [`# ${store.name}`, "", `> ${settings.seo.description || store.tagline}`, "", "Prices are in Indian rupees and include taxes. Delivery is within India.", ""];
  for (const c of categories) {
    const inside = products.filter((p) => p.categoryIds.includes(c.id));
    if (!inside.length) continue;
    out.push(`## ${c.name}`, "", ...(c.description ? [c.description, ""] : []));
    for (const p of inside) {
      const packs = p.variants.map((v) => `${v.title} ${formatINR(v.pricePaise)}${v.available > 0 ? "" : " (sold out)"}`).join(", ");
      out.push(`- [${p.title}](${site}/products/${p.slug}): ${p.blurb ? `${p.blurb} ` : ""}${packs}`);
    }
    out.push("");
  }
  out.push("## Ordering and delivery", "", `- Order at ${site}/shop`, `- Ways to pay: ${methods.map((m) => PAY[m]).join(", ") || "ask the store"}`, ...zones.map((z) => `- ${z.name}${z.delivery_estimate ? `: ${z.delivery_estimate}` : ""}`), `- Track an order: ${site}/track-order`, "");
  if (faqs.length) out.push("## Questions", "", ...faqs.flatMap((f) => [`- ${fillStoreTokens(f.question, settings)}`, `  ${plainText(fillStoreTokens(f.answer_md, settings))}`]), "");
  out.push("## More", "", `- [About](${site}/about)`, `- [Contact](${site}/contact)`, ...policies.map((p) => `- [${p.title}](${site}/policies/${p.slug})`), "");
  return new Response(out.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
