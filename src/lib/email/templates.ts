import { formatINR } from "@/lib/money";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import type { AllSettings } from "@/lib/settings/schema";

export function escapeHtml(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? "");
}

/** How the shop looks in emails (from Settings → Brand). */
export type EmailBrand = {
  siteUrl: string;
  name: string;
  tagline: string;
  email: string;
  phone: string;
  /** Full address of the logo picture, or null to write the shop's name instead. */
  logoUrl: string | null;
  ink: string;
  accent: string;
};

export function emailBrand(settings: Pick<AllSettings, "store" | "brand" | "theme">, siteUrl: string): EmailBrand {
  const logo = settings.brand.logo_url;
  return {
    siteUrl,
    name: settings.store.name,
    tagline: settings.store.tagline,
    email: settings.store.email,
    phone: settings.store.phone,
    logoUrl: !logo || /\.svg($|\?)/i.test(logo) ? null : logo.startsWith("http") ? logo : `${siteUrl}${logo}`,
    ink: settings.theme.ink,
    accent: settings.theme.accent,
  };
}

/** A piece of an email: how it looks, and the same thing as plain text. */
export type EmailBlock = { html: string; text: string };

const FONT = "Arial,Helvetica,sans-serif";
const MUTED = "#55605A";
const LINE = "#E1E5E2";

export function paragraph(text: string, options: { strong?: boolean; muted?: boolean } = {}): EmailBlock {
  return {
    html: `<p style="margin:0 0 16px;font-size:${options.muted ? 13 : 15}px;line-height:1.6;color:${options.muted ? MUTED : "#1B241F"};${options.strong ? "font-weight:bold;" : ""}">${escapeHtml(text).replace(/\r?\n/g, "<br>")}</p>`,
    text,
  };
}

/** A tinted box for the one thing the reader must not miss. */
export function notice(text: string): EmailBlock {
  return { html: `<p style="margin:0 0 20px;padding:14px 16px;background:#FFF5D6;font-size:15px;line-height:1.6;color:#1B241F;">${escapeHtml(text)}</p>`, text };
}

export function codeBox(code: string): EmailBlock {
  return {
    html: `<p style="margin:0 0 20px;padding:18px 16px;border:2px dashed #9AA69E;text-align:center;font-family:'Courier New',monospace;font-size:20px;font-weight:bold;letter-spacing:1px;color:#1B241F;">${escapeHtml(code)}</p>`,
    text: code,
  };
}

/** Rows of "name … amount" (used for order lines and totals). */
export function table(rows: { label: string; note?: string; value: string; strong?: boolean }[]): EmailBlock {
  return {
    html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">${rows
      .map(
        (r) =>
          `<tr><td style="padding:9px 0;border-bottom:1px solid ${LINE};font-size:${r.strong ? 16 : 14}px;${r.strong ? "font-weight:bold;" : ""}color:#1B241F;">${escapeHtml(r.label)}${
            r.note ? `<br><span style="font-size:13px;color:${MUTED};">${escapeHtml(r.note)}</span>` : ""
          }</td><td style="padding:9px 0;border-bottom:1px solid ${LINE};font-size:${r.strong ? 16 : 14}px;${r.strong ? "font-weight:bold;" : ""}color:#1B241F;text-align:right;white-space:nowrap;vertical-align:top;">${escapeHtml(r.value)}</td></tr>`,
      )
      .join("")}</table>`,
    text: rows.map((r) => `${r.label}${r.note ? ` (${r.note})` : ""}: ${r.value}`).join("\n"),
  };
}

export function lines(title: string, rows: string[]): EmailBlock {
  return {
    html: `<p style="margin:0 0 4px;font-size:13px;font-weight:bold;color:${MUTED};">${escapeHtml(title)}</p><p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#1B241F;">${rows.map(escapeHtml).join("<br>")}</p>`,
    text: [`${title}:`, ...rows].join("\n"),
  };
}

/** Every email the shop sends: email-client-safe HTML (tables + inline styles) and a plain-text copy. */
export function renderEmail(input: {
  brand: EmailBrand;
  heading: string;
  greeting?: string | null;
  blocks: EmailBlock[];
  button?: { label: string; url: string };
  footnote?: string;
}): { html: string; text: string } {
  const { brand } = input;
  const blocks = input.blocks.filter((b) => b.html || b.text);
  const contact = [brand.email, brand.phone ? `+91 ${brand.phone}` : ""].filter(Boolean).join(" or ");
  const head = brand.logoUrl
    ? `<img src="${escapeHtml(brand.logoUrl)}" height="40" alt="${escapeHtml(brand.name)}" style="display:block;border:0;height:40px;width:auto;">`
    : `<span style="font-size:22px;font-weight:bold;color:${brand.ink};">${escapeHtml(brand.name)}</span>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(input.heading)}</title></head>
<body style="margin:0;padding:0;background:#F1F3F1;font-family:${FONT};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F3F1;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#FFFFFF;">
<tr><td style="height:8px;background:${brand.accent};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:24px 28px 0;">${head}</td></tr>
<tr><td style="padding:24px 28px 8px;">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:${brand.ink};">${escapeHtml(input.heading)}</h1>
${input.greeting ? paragraph(input.greeting).html : ""}${blocks.map((b) => b.html).join("\n")}
${
  input.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr><td style="background:${brand.ink};"><a href="${escapeHtml(input.button.url)}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:bold;color:#FFFFFF;text-decoration:none;">${escapeHtml(input.button.label)}</a></td></tr></table>`
    : ""
}
</td></tr>
<tr><td style="padding:18px 28px 26px;border-top:1px solid ${LINE};">
<p style="margin:0;font-size:12px;line-height:1.6;color:${MUTED};">${escapeHtml(input.footnote ?? (contact ? `Questions? Reply to this email or reach us at ${contact}.` : "Questions? Reply to this email."))}</p>
<p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:${MUTED};">${escapeHtml(brand.name)}${brand.tagline ? `. ${escapeHtml(brand.tagline)}.` : ""}</p>
</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    input.heading,
    "",
    ...(input.greeting ? [input.greeting, ""] : []),
    ...blocks.flatMap((b) => [b.text, ""]),
    ...(input.button ? [`${input.button.label}: ${input.button.url}`, ""] : []),
    input.footnote ?? (contact ? `Questions? Reach us at ${contact}.` : ""),
    brand.name,
  ].join("\n");
  return { html, text };
}

export type EmailOrder = {
  order_number: string;
  customer_name: string;
  payment_method: string;
  payment_status: string;
  subtotal_paise: number;
  discount_paise: number;
  shipping_paise: number;
  cod_fee_paise: number;
  tax_paise: number;
  prices_include_tax: boolean;
  total_paise: number;
  gift_card_paise: number;
  discount_code: string | null;
  delivery_date: string | null;
  delivery_slot: string | null;
  shipping_address: Record<string, string | undefined>;
  items: { title: string; variant_title: string | null; quantity: number; line_total_paise: number }[];
};

export function addressLines(a: Record<string, string | undefined>): string[] {
  return [
    a.full_name,
    a.line1,
    a.line2,
    a.landmark ? `Landmark: ${a.landmark}` : undefined,
    [a.city, a.state, a.pincode].filter(Boolean).join(", "),
    a.phone ? `Phone: ${a.phone}` : undefined,
  ].filter((l): l is string => !!l && l.trim() !== "");
}

/** The order's lines, totals and address, ready to put in an email. */
export function orderBlocks(order: EmailOrder): EmailBlock[] {
  const totals: Parameters<typeof table>[0] = [{ label: "Subtotal", value: formatINR(order.subtotal_paise) }];
  if (order.discount_paise > 0) totals.push({ label: `Discount${order.discount_code ? ` (${order.discount_code})` : ""}`, value: `−${formatINR(order.discount_paise)}` });
  totals.push({ label: "Delivery", value: order.shipping_paise === 0 ? "Free" : formatINR(order.shipping_paise) });
  if (order.cod_fee_paise > 0) totals.push({ label: "Cash on delivery fee", value: formatINR(order.cod_fee_paise) });
  if (order.tax_paise > 0 && !order.prices_include_tax) totals.push({ label: "GST", value: formatINR(order.tax_paise) });
  totals.push({ label: "Total", value: formatINR(order.total_paise), strong: true });
  if (order.gift_card_paise > 0) {
    totals.push({ label: "Paid with gift card", value: `−${formatINR(order.gift_card_paise)}` });
    totals.push({ label: "Left to pay", value: formatINR(order.total_paise - order.gift_card_paise), strong: true });
  }
  const when = order.delivery_date ? `${dayLabel(order.delivery_date)}${order.delivery_slot ? `, ${order.delivery_slot}` : ""}` : null;
  return [
    table(order.items.map((i) => ({ label: `${i.title} × ${i.quantity}`, note: i.variant_title ?? undefined, value: formatINR(i.line_total_paise) }))),
    table(totals),
    ...(when ? [lines("Delivery slot", [when])] : []),
    lines("Delivering to", addressLines(order.shipping_address)),
  ];
}
