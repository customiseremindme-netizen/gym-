"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { check, runAdminAction, UserFacingError, type ActionResult } from "@/lib/admin/action";
import { logAdminAction } from "@/lib/audit";
import { B2B_STATUSES, type B2bStatus } from "@/lib/b2b/options";
import { revalidateStorefront } from "@/lib/cache";
import { sendEmail } from "@/lib/email/send";
import { replyAddress } from "@/lib/email/sender";
import { emailBrand, lines, paragraph, renderEmail } from "@/lib/email/templates";
import { joinNewsletter, leaveNewsletter } from "@/lib/newsletter";
import { whyNoMail } from "@/lib/notifications/reach";
import { getAllSettings } from "@/lib/settings";
import { getRequestSiteUrl } from "@/lib/site-url";
import { pluralize } from "@/lib/utils";
import { emailSchema } from "@/lib/validation/common";
import { firstName } from "@/lib/whatsapp-templates";

const id = z.uuid();
const ids = z.array(z.uuid()).min(1).max(250);
/** Customers are known by their email address. Phone orders have a made-up one (see lib/orders/contact.ts). */
const person = z.string().trim().toLowerCase().min(3).max(254).includes("@");
const people = z.array(person).min(1).max(250);
const tag = z.string().trim().min(1, "Type a tag").max(40, "Keep tags under 40 characters");

const HOME = "/admin/customers";

// ----------------------------------------------------------------- customers
export async function saveCustomerNotesAction(email: string, values: unknown): Promise<ActionResult> {
  return runAdminAction("customers.read", async ({ db }) => {
    const key = person.parse(email);
    const data = z.object({ note: z.string().trim().max(3000, "Keep the note under 3000 characters"), tags: z.array(tag).max(30, "Use up to 30 tags") }).parse(values);
    check(await db.from("customers_meta").upsert({ email: key, note: data.note || null, tags: [...new Set(data.tags)] }));
    await logAdminAction({ action: "customer.note", entityType: "customer", entityId: null, summary: `Changed the note or tags of ${key}` });
    revalidatePath(HOME, "layout");
    return { ok: true, message: "Customer saved." };
  });
}

/** Adds a tag to many customers, or takes it away. */
export async function tagCustomersAction(add: boolean, emails: string[], text: string): Promise<ActionResult> {
  return runAdminAction("customers.read", async ({ db }) => {
    const list = people.parse(emails);
    const parsed = tag.safeParse(text);
    if (!parsed.success) throw new UserFacingError(parsed.error.issues[0]!.message);
    const { data: known } = check(await db.from("customers_meta").select("email, tags").in("email", list));
    const before = new Map((known ?? []).map((m) => [m.email, (m.tags as string[] | null) ?? []]));
    for (const email of list) {
      const now = before.get(email) ?? [];
      const next = add ? [...new Set([...now, parsed.data])].slice(0, 30) : now.filter((t) => t !== parsed.data);
      if (next.length !== now.length) check(await db.from("customers_meta").upsert({ email, tags: next }));
    }
    await logAdminAction({ action: "customer.tag", entityType: "customer", entityId: null, summary: `${add ? "Tagged" : "Took a tag from"} ${pluralize(list.length, "customer")}: ${parsed.data}` });
    revalidatePath(HOME, "layout");
    return { ok: true, message: add ? `Tagged ${pluralize(list.length, "customer")}.` : `Removed the tag from ${pluralize(list.length, "customer")}.` };
  });
}

// --------------------------------------------------------------- mailing list
const newSubscriber = z.object({ email: emailSchema, how: z.string().trim().min(3, "Say how they agreed, for example “At our shop”").max(200) });

/** Staff may only add people who said yes. How they did is kept with the address. */
export async function addSubscriberAction(values: unknown): Promise<ActionResult> {
  return runAdminAction("marketing.write", async () => {
    const data = newSubscriber.parse(values);
    const added = await joinNewsletter(data.email, "staff", `Told our team yes: ${data.how}`);
    if (!added) return { ok: false, message: null, errors: { email: "This address is already on the list." } };
    await logAdminAction({ action: "subscriber.add", entityType: "subscriber", entityId: null, summary: `Added ${data.email} to the mailing list` });
    revalidatePath(HOME, "layout");
    return { ok: true, message: "Added to the list." };
  });
}

export async function unsubscribeCustomerAction(email: string): Promise<ActionResult> {
  return runAdminAction("marketing.write", async () => {
    const key = person.parse(email);
    await leaveNewsletter({ email: key });
    await logAdminAction({ action: "subscriber.remove", entityType: "subscriber", entityId: null, summary: `Took ${key} off the mailing list` });
    revalidatePath(HOME, "layout");
    return { ok: true, message: "They won't get news from you any more." };
  });
}

export async function unsubscribeManyAction(list: string[]): Promise<ActionResult> {
  return runAdminAction("marketing.write", async ({ db }) => {
    const { data } = check(await db.from("subscribers").select("email").in("id", ids.parse(list)));
    for (const s of data ?? []) await leaveNewsletter({ email: s.email });
    const n = data?.length ?? 0;
    await logAdminAction({ action: "subscriber.remove", entityType: "subscriber", entityId: null, summary: `Took ${pluralize(n, "address", "addresses")} off the mailing list` });
    revalidatePath(HOME, "layout");
    return { ok: true, message: `${pluralize(n, "address", "addresses")} taken off the list.` };
  });
}

/** Forgets addresses completely. To respect a "no", take them off the list instead. */
export async function deleteSubscribersAction(list: string[]): Promise<ActionResult> {
  return runAdminAction("marketing.write", async ({ db }) => {
    const { data } = check(await db.from("subscribers").select("email").in("id", ids.parse(list)));
    for (const s of data ?? []) await leaveNewsletter({ email: s.email });
    check(await db.from("subscribers").delete().in("id", list), "Could not delete these addresses.");
    const n = data?.length ?? 0;
    await logAdminAction({ action: "subscriber.delete", entityType: "subscriber", entityId: null, summary: `Deleted ${pluralize(n, "address", "addresses")} from the mailing list` });
    revalidatePath(HOME, "layout");
    return { ok: true, message: `${pluralize(n, "address", "addresses")} deleted.` };
  });
}

// ------------------------------------------------------------------ messages
/** A message was opened: it no longer counts as new. */
export async function readMessageAction(message: string): Promise<ActionResult> {
  return runAdminAction("customers.read", async ({ db }) => {
    check(await db.from("contact_messages").update({ status: "read" }).eq("id", id.parse(message)).eq("status", "new"));
    revalidatePath("/admin", "layout");
    return { ok: true, message: null };
  });
}

const MARKED = { new: "Marked as new.", read: "Back in the open messages.", archived: "Archived." } as const;

export async function markMessageAction(status: keyof typeof MARKED, message: string): Promise<ActionResult> {
  return runAdminAction("customers.read", async ({ db }) => {
    const to = z.enum(["new", "read", "archived"]).parse(status);
    check(await db.from("contact_messages").update({ status: to }).eq("id", id.parse(message)));
    revalidatePath("/admin", "layout");
    return { ok: true, message: MARKED[to] };
  });
}

/** Emails an answer to a message from the contact page, and keeps it with the message. */
export async function replyToMessageAction(message: string, text: string): Promise<ActionResult> {
  return runAdminAction("customers.read", async ({ db, user }) => {
    const answer = z.string().trim().min(2, "Write your answer first").max(5000, "Keep the answer under 5000 characters").safeParse(text);
    if (!answer.success) return { ok: false, message: null, errors: { reply: answer.error.issues[0]!.message } };
    const { data: m } = check(await db.from("contact_messages").select("id, name, email, subject, message").eq("id", id.parse(message)).maybeSingle());
    if (!m) throw new UserFacingError("This message was deleted.");
    const closed = whyNoMail(m.email);
    if (closed) throw new UserFacingError(`${closed} Answer from your own mailbox or on WhatsApp instead.`);
    const [settings, site] = await Promise.all([getAllSettings(), getRequestSiteUrl()]);
    const mail = renderEmail({
      brand: emailBrand(settings, site),
      heading: m.subject || "Your message to us",
      greeting: `Hi ${firstName(m.name)},`,
      blocks: [paragraph(answer.data), lines("You wrote", m.message.split("\n").slice(0, 40))],
    });
    const sent = await sendEmail({ to: m.email, subject: m.subject ? `Re: ${m.subject}` : `Your message to ${settings.store.name}`, replyTo: replyAddress(settings), fromName: settings.notifications.from_name || settings.store.name, ...mail });
    if (sent.status !== "sent") throw new UserFacingError("The email could not be sent. Your answer is still here, so you can try again.");
    check(await db.from("contact_messages").update({ status: "read", reply: answer.data, replied_at: new Date().toISOString(), replied_by: user.id }).eq("id", m.id));
    await logAdminAction({ action: "message.reply", entityType: "contact_message", entityId: m.id, summary: `Answered a message from ${m.name}` });
    revalidatePath("/admin", "layout");
    return { ok: true, message: `Your answer is on its way to ${m.email}.` };
  });
}

export async function deleteMessageAction(message: string): Promise<ActionResult> {
  return runAdminAction("customers.read", async ({ db }) => {
    check(await db.from("contact_messages").delete().eq("id", id.parse(message)));
    await logAdminAction({ action: "message.delete", entityType: "contact_message", entityId: message, summary: "Deleted a message" });
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Message deleted." };
  });
}

// ----------------------------------------------------------------- wholesale
export async function saveEnquiryAction(enquiry: string, values: unknown): Promise<ActionResult> {
  return runAdminAction("customers.read", async ({ db }) => {
    const data = z.object({ status: z.enum(B2B_STATUSES.map((s) => s.value) as [B2bStatus, ...B2bStatus[]]), admin_notes: z.string().trim().max(4000, "Keep the note under 4000 characters") }).parse(values);
    const { data: saved } = check(await db.from("b2b_enquiries").update({ status: data.status, admin_notes: data.admin_notes || null }).eq("id", id.parse(enquiry)).select("business_name").maybeSingle());
    if (!saved) throw new UserFacingError("This enquiry was deleted.");
    await logAdminAction({ action: "b2b.update", entityType: "b2b_enquiry", entityId: enquiry, summary: `Wholesale enquiry of ${saved.business_name}: ${data.status}` });
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Enquiry saved." };
  });
}

export async function deleteEnquiryAction(enquiry: string): Promise<ActionResult> {
  return runAdminAction("customers.read", async ({ db }) => {
    check(await db.from("b2b_enquiries").delete().eq("id", id.parse(enquiry)));
    await logAdminAction({ action: "b2b.delete", entityType: "b2b_enquiry", entityId: enquiry, summary: "Deleted a wholesale enquiry" });
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Enquiry deleted." };
  });
}

// ------------------------------------------------------------------- reviews
const REVIEWED = { approved: "The review shows in your shop now.", rejected: "Kept out of the shop.", spam: "Moved to spam.", pending: "Back in the list to check." } as const;

export async function setReviewStatusAction(status: keyof typeof REVIEWED, review: string): Promise<ActionResult> {
  return runAdminAction("reviews.moderate", async ({ db }) => {
    const to = z.enum(["approved", "rejected", "spam", "pending"]).parse(status);
    check(await db.from("reviews").update({ status: to, approved_at: to === "approved" ? new Date().toISOString() : null }).eq("id", id.parse(review)));
    await logAdminAction({ action: "review.moderate", entityType: "review", entityId: review, summary: `Review: ${to}` });
    revalidateStorefront();
    revalidatePath("/admin", "layout");
    return { ok: true, message: REVIEWED[to] };
  });
}

export async function replyToReviewAction(review: string, text: string): Promise<ActionResult> {
  return runAdminAction("reviews.moderate", async ({ db }) => {
    const answer = z.string().trim().max(1000, "Keep the answer under 1000 characters").safeParse(text);
    if (!answer.success) return { ok: false, message: null, errors: { reply: answer.error.issues[0]!.message } };
    check(await db.from("reviews").update({ admin_reply: answer.data || null }).eq("id", id.parse(review)));
    await logAdminAction({ action: "review.reply", entityType: "review", entityId: review, summary: answer.data ? "Answered a review" : "Removed the answer to a review" });
    revalidateStorefront();
    revalidatePath("/admin/customers/reviews");
    return { ok: true, message: answer.data ? "Answer saved." : "Answer removed." };
  });
}

export async function deleteReviewAction(review: string): Promise<ActionResult> {
  return runAdminAction("reviews.moderate", async ({ db }) => {
    check(await db.from("reviews").delete().eq("id", id.parse(review)));
    await logAdminAction({ action: "review.delete", entityType: "review", entityId: review, summary: "Deleted a review" });
    revalidateStorefront();
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Review deleted." };
  });
}

/** Takes one photo or the video out of a review, for example when it shows something it shouldn't. */
export async function deleteReviewMediaAction(media: string): Promise<ActionResult> {
  return runAdminAction("reviews.moderate", async ({ db }) => {
    check(await db.from("review_media").delete().eq("id", id.parse(media)));
    await logAdminAction({ action: "review.media_delete", entityType: "review_media", entityId: media, summary: "Took a photo or video out of a review" });
    revalidateStorefront();
    revalidatePath("/admin/customers/reviews");
    return { ok: true, message: "Taken out of the review." };
  });
}
