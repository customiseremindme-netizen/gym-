"use server";

import { z } from "zod";
import { BUSINESS_TYPES, labelOf, QUANTITY_RANGES } from "@/lib/b2b/options";
import { getServiceDb } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";
import { emailBrand, paragraph, renderEmail, table } from "@/lib/email/templates";
import { logError } from "@/lib/monitoring";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { emailSchema, INDIAN_STATES, nameSchema, phoneSchema, toFieldErrors } from "@/lib/validation/common";
import type { FormAnswer } from "./engagement";

const values = <T extends readonly { value: string }[]>(list: T) => list.map((o) => o.value) as [string, ...string[]];

const schema = z.object({
  business_name: z.string().trim().min(2, "Type the name of your business").max(160),
  contact_name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), "A GSTIN has 15 characters. Leave it empty if you don't have one."),
  business_type: z.enum(values(BUSINESS_TYPES), { error: "Choose what fits best" }),
  city: z.string().trim().min(2, "Type your city").max(80),
  state: z.enum(INDIAN_STATES, { error: "Choose your state" }),
  products: z.array(z.string().trim().min(1).max(160)).min(1, "Tick at least one").max(30),
  quantity: z.enum(values(QUANTITY_RANGES), { error: "Choose a quantity" }),
  message: z.string().trim().max(2000, "Please keep it under 2000 characters"),
});

/** A shop, café or office asks for wholesale prices. Kept for the admin and emailed to the store. */
export async function submitWholesaleAction(data: FormData): Promise<FormAnswer> {
  const field = (name: string) => String(data.get(name) ?? "");
  const parsed = schema.safeParse({
    ...Object.fromEntries(["business_name", "contact_name", "email", "phone", "gstin", "business_type", "city", "state", "quantity", "message"].map((n) => [n, field(n)])),
    products: data.getAll("products").map(String),
  });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  const done = { ok: true, message: "Thank you. We'll write back with prices, usually within two working days." };
  if (field("hp_check")) return done;
  if (!(await checkRateLimit("b2b", await getClientIp()))) return { ok: false, message: "We have several requests from you already. Please try again later, or write to us." };
  const db = getServiceDb();
  if (!db) return { ok: false, message: "This form isn't working right now. Please write to us instead." };
  const d = parsed.data;
  const { error } = await db.from("b2b_enquiries").insert({ ...d, gstin: d.gstin || null, message: d.message || null });
  if (error) {
    logError("b2b.insert", error);
    return { ok: false, message: "We couldn't send this. Please try again or write to us." };
  }
  const settings = await getAllSettings();
  if (settings.notifications.admin_recipients.length) {
    const site = await getRequestSiteUrl();
    const mail = renderEmail({
      brand: emailBrand(settings, site),
      heading: "New wholesale request",
      blocks: [
        table([
          { label: "Business", value: d.business_name, strong: true },
          { label: "Type", value: labelOf(BUSINESS_TYPES, d.business_type) },
          { label: "Contact", value: d.contact_name },
          { label: "Email", value: d.email },
          { label: "Mobile", value: d.phone },
          ...(d.gstin ? [{ label: "GSTIN", value: d.gstin }] : []),
          { label: "Place", value: `${d.city}, ${d.state}` },
          { label: "Wants", value: d.products.join(", ") },
          { label: "Quantity", value: labelOf(QUANTITY_RANGES, d.quantity) },
        ]),
        ...(d.message ? [paragraph(d.message)] : []),
      ],
      button: { label: "Open wholesale requests", url: `${site}/admin/customers/wholesale` },
      footnote: "Reply to this email to answer them.",
    });
    await sendEmail({ to: settings.notifications.admin_recipients, subject: `Wholesale request: ${d.business_name}, ${d.city}`, replyTo: d.email, fromName: settings.notifications.from_name || settings.store.name, ...mail });
  }
  return done;
}
