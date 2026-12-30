import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DiscountEditor } from "@/components/admin/discounts/discount-editor";
import { knownCustomerTags } from "@/lib/admin/customers";
import { todayIST } from "@/lib/admin/date-range";
import { loadDiscount, pickedFor } from "@/lib/admin/discounts";
import { whenText } from "@/lib/admin/format";
import { requireStaffPage } from "@/lib/auth/session";
import { getRequestSiteUrl } from "@/lib/site-url";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireStaffPage("marketing.write");
  const discount = await loadDiscount((await params).id);
  return { title: discount ? discount.draft.code || discount.draft.title : "Discount" };
}

export default async function DiscountPage({ params }: Props) {
  await requireStaffPage("marketing.write");
  const discount = await loadDiscount((await params).id);
  if (!discount) notFound();
  const { draft, stats } = discount;
  const [picked, tags, site] = await Promise.all([pickedFor(draft), knownCustomerTags(), getRequestSiteUrl()]);
  return (
    <DiscountEditor
      key={discount.id}
      id={discount.id}
      start={draft}
      state={discount.state}
      stats={{ orders: stats.orders, given: stats.givenPaise, sales: stats.salesPaise, last: stats.last ? whenText(stats.last) : null }}
      picked={picked}
      tags={tags}
      site={site}
      today={todayIST()}
    />
  );
}
