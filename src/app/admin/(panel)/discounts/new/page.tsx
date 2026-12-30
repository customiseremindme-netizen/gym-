import type { Metadata } from "next";
import { DiscountEditor } from "@/components/admin/discounts/discount-editor";
import { knownCustomerTags } from "@/lib/admin/customers";
import { todayIST } from "@/lib/admin/date-range";
import { loadDiscount, pickedFor } from "@/lib/admin/discounts";
import { param, type SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { blankDiscount, isDiscountKind } from "@/lib/commerce/discount-draft";
import { getRequestSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = { title: "Create discount" };

export default async function NewDiscountPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaffPage("marketing.write");
  const params = await searchParams;
  const today = todayIST();
  const from = param(params, "from");
  const kind = param(params, "kind");
  const like = from ? await loadDiscount(from) : null;
  const start = like ? { ...like.draft, code: "", title: like.draft.title, start_day: today, start_time: "00:00", has_end: false, end_day: "", end_time: "23:59", is_active: true } : blankDiscount(isDiscountKind(kind) ? kind : "order", today);
  const [picked, tags, site] = await Promise.all([pickedFor(start), knownCustomerTags(), getRequestSiteUrl()]);
  return <DiscountEditor key={from || start.kind} id={null} start={start} picked={picked} tags={tags} site={site} today={today} />;
}
