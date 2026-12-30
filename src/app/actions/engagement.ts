"use server";

import { z } from "zod";
import { getServiceDb } from "@/lib/db/client";
import { getSessionUser } from "@/lib/auth/session";
import { attachReviewMedia } from "@/lib/reviews/media";
import { getAllSettings } from "@/lib/settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/request";
import { randomToken } from "@/lib/security/tokens";
import { emailSchema, nameSchema, phoneSchema, toFieldErrors, type FieldErrors } from "@/lib/validation/common";
import { sendEmail } from "@/lib/email/send";
import { emailBrand, lines, paragraph, renderEmail } from "@/lib/email/templates";
import { getRequestSiteUrl } from "@/lib/site-url";
import { logError } from "@/lib/monitoring";

export type FormAnswer = { ok: boolean; message: string | null; errors?: FieldErrors };

const flag = (v: FormDataEntryValue | null) => v === "on" || v === "true";
const text = (formData: FormData, name: string) => String(formData.get(name) ?? "");
/** Spam robots fill in the hidden field; they are told everything went fine. */
const isRobot = (formData: FormData) => text(formData, "hp_check") !== "";

// ---------------------------------------------------------------- newsletter
const newsletterSchema = z.object({
  email: emailSchema,
  consent: z.literal(true, { error: "Please tick the box so we know you want these emails" }),
  source: z.string().max(40),
});

export async function subscribeNewsletterAction(formData: FormData): Promise<FormAnswer> {
  const parsed = newsletterSchema.safeParse({ email: text(formData, "email"), consent: flag(formData.get("consent")), source: text(formData, "source") || "website" });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  const done = { ok: true, message: "You're on the list. Every email has a link to unsubscribe." };
  if (isRobot(formData)) return done;
  if (!(await checkRateLimit("newsletter", await getClientIp()))) return { ok: false, message: "That was a lot of attempts. Please try again later." };
  const db = getServiceDb();
  const settings = await getAllSettings();
  if (!db || !settings.newsletter.enabled) return { ok: false, message: "Sign-ups are closed at the moment." };

  const { data: existing } = await db.from("subscribers").select("id, status").eq("email", parsed.data.email).maybeSingle();
  if (existing?.status === "subscribed") return done;
  const record = {
    email: parsed.data.email,
    status: "subscribed",
    consent_text: settings.newsletter.consent_text,
    consent_at: new Date().toISOString(),
    source: parsed.data.source,
    unsubscribed_at: null,
  };
  const { error } = existing ? await db.from("subscribers").update(record).eq("id", existing.id) : await db.from("subscribers").insert({ ...record, unsubscribe_token: randomToken(24) });
  if (error) {
    logError("newsletter.subscribe", error);
    return { ok: false, message: "We couldn't sign you up. Please try again." };
  }
  return done;
}

export async function unsubscribeAction(formData: FormData): Promise<FormAnswer> {
  const token = text(formData, "token");
  const bad = { ok: false, message: "This link isn't valid any more. Write to us and we'll take you off the list." };
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return bad;
  const db = getServiceDb();
  if (!db) return { ok: false, message: "Please try again later." };
  const { data, error } = await db.from("subscribers").update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString() }).eq("unsubscribe_token", token).select("id").maybeSingle();
  if (error || !data) return bad;
  return { ok: true, message: "You're off the list. We won't send you any more news." };
}

// -------------------------------------------------------------------- contact
const contactSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: z.union([z.literal("").transform(() => null), phoneSchema]),
  subject: z.string().trim().max(160),
  message: z.string().trim().min(10, "Please write a little more").max(4000, "Please keep it under 4000 characters"),
});

export async function submitContactAction(formData: FormData): Promise<FormAnswer> {
  const parsed = contactSchema.safeParse({ name: text(formData, "name"), email: text(formData, "email"), phone: text(formData, "phone").trim(), subject: text(formData, "subject"), message: text(formData, "message") });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  const done = { ok: true, message: "Thank you, we have your message. We'll reply by email." };
  if (isRobot(formData)) return done;
  if (!(await checkRateLimit("contact", await getClientIp()))) return { ok: false, message: "You've sent several messages already. Please try again later." };
  const db = getServiceDb();
  if (!db) return { ok: false, message: "This form isn't working right now. Please email us instead." };
  const d = parsed.data;
  const { error } = await db.from("contact_messages").insert({ name: d.name, email: d.email, phone: d.phone, subject: d.subject || null, message: d.message });
  if (error) {
    logError("contact.insert", error);
    return { ok: false, message: "We couldn't send your message. Please try again." };
  }
  const settings = await getAllSettings();
  if (settings.notifications.admin_recipients.length) {
    const site = await getRequestSiteUrl();
    const mail = renderEmail({
      brand: emailBrand(settings, site),
      heading: "New message from the website",
      blocks: [lines("From", [d.name, d.email, d.phone ? `+91 ${d.phone}` : ""].filter(Boolean)), ...(d.subject ? [paragraph(d.subject, { strong: true })] : []), paragraph(d.message)],
      button: { label: "Open messages", url: `${site}/admin/customers/messages` },
      footnote: "Reply to this email to answer the customer.",
    });
    await sendEmail({ to: settings.notifications.admin_recipients, subject: `Website message from ${d.name}${d.subject ? `: ${d.subject}` : ""}`, replyTo: d.email, fromName: settings.notifications.from_name || settings.store.name, ...mail });
  }
  return done;
}

// ---------------------------------------------------------- "back in stock"
const alertSchema = z.object({ email: emailSchema, variant_id: z.uuid() });

export async function stockAlertAction(formData: FormData): Promise<FormAnswer> {
  const parsed = alertSchema.safeParse({ email: text(formData, "email"), variant_id: text(formData, "variant_id") });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  const done = { ok: true, message: "We'll email you once, as soon as it's back." };
  if (isRobot(formData)) return done;
  if (!(await checkRateLimit("stockAlert", await getClientIp()))) return { ok: false, message: "That was a lot of requests. Please try again later." };
  const db = getServiceDb();
  if (!db) return { ok: false, message: "This isn't working right now. Please try again later." };
  const { data: variant } = await db.from("product_variants").select("id").eq("id", parsed.data.variant_id).maybeSingle();
  if (!variant) return { ok: false, message: "We couldn't find that pack." };
  const { data: waiting } = await db.from("stock_alerts").select("id").eq("variant_id", variant.id).eq("email", parsed.data.email).is("notified_at", null).limit(1);
  if (waiting?.length) return done;
  let { error } = await db.from("stock_alerts").insert({ variant_id: variant.id, email: parsed.data.email });
  // They got this email once before and ask again: the old request is opened again.
  if (error?.code === "23505") ({ error } = await db.from("stock_alerts").update({ notified_at: null }).eq("variant_id", variant.id).eq("email", parsed.data.email));
  if (error) {
    logError("stock_alert.insert", error);
    return { ok: false, message: "We couldn't save that. Please try again." };
  }
  return done;
}

// -------------------------------------------------- reviews (checked by staff first)
const reviewSchema = z.object({
  product_id: z.uuid(),
  rating: z.coerce.number({ error: "Choose a rating" }).int().min(1, "Choose a rating").max(5),
  title: z.string().trim().max(120),
  body: z.string().trim().min(10, "Please write a little more").max(2000, "Please keep it under 2000 characters"),
  author_name: nameSchema.max(60, "Use 60 characters or fewer"),
});

export async function submitReviewAction(formData: FormData): Promise<FormAnswer> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Please sign in to write a review." };
  const parsed = reviewSchema.safeParse({ product_id: text(formData, "product_id"), rating: formData.get("rating") ?? undefined, title: text(formData, "title"), body: text(formData, "body"), author_name: text(formData, "author_name") });
  if (!parsed.success) return { ok: false, message: null, errors: toFieldErrors(parsed.error) };
  const done = { ok: true, message: "Thank you. Your review appears here once we've read it." };
  if (isRobot(formData)) return done;
  if (!(await checkRateLimit("review", user.id))) return { ok: false, message: "Please wait a while before writing another review." };
  const db = getServiceDb();
  const settings = await getAllSettings();
  if (!db || !settings.reviews.enabled) return { ok: false, message: "Reviews are closed at the moment." };
  const d = parsed.data;

  const { data: product } = await db.from("products").select("id, status").eq("id", d.product_id).maybeSingle();
  if (product?.status !== "published") return { ok: false, message: "This product can't be reviewed." };
  const { data: bought } = await db
    .from("order_items")
    .select("id, orders!inner(user_id, payment_status)")
    .eq("product_id", product.id)
    .eq("orders.user_id", user.id)
    .in("orders.payment_status", ["paid", "cod_collected", "partially_refunded"])
    .limit(1);
  const verified = !!bought?.length;
  if (settings.reviews.require_verified_purchase && !verified) return { ok: false, message: "Only customers who bought this product here can review it." };

  const { data: created, error } = await db
    .from("reviews")
    .insert({
      product_id: product.id,
      user_id: user.id,
      rating: d.rating,
      title: d.title || null,
      body: d.body,
      author_name: d.author_name,
      is_verified_purchase: verified,
      // Reviews full of links are almost always spam: they wait in the Spam tab for a person to look at.
      status: (`${d.title} ${d.body}`.match(/https?:\/\/|www\./gi) ?? []).length > 1 ? "spam" : "pending",
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, message: "You have already reviewed this product. Thank you!" };
    logError("review.insert", error);
    return { ok: false, message: "We couldn't save your review. Please try again." };
  }
  const media = formData.getAll("media_id").map(String);
  if (created && media.length && (settings.reviews.allow_photos || settings.reviews.allow_video)) await attachReviewMedia(created.id, user.id, media).catch((e) => logError("review.media_attach", e));
  return done;
}
