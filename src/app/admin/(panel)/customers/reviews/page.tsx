import type { Metadata } from "next";
import { BadgeCheck, MessageSquareHeart, Star } from "lucide-react";
import { deleteReviewAction, setReviewStatusAction } from "@/app/admin/_actions/customers";
import { ReviewAnswer, ReviewMedia, ReviewSettings } from "@/components/admin/customers/reviews";
import { ActionButton } from "@/components/admin/ui/action-button";
import { TextLink } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { Banner, Card, EmptyState, Page, Stack } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { Thumb } from "@/components/admin/ui/thumb";
import { loadReviews, type ReviewRow } from "@/lib/admin/customers";
import { whenText } from "@/lib/admin/format";
import type { SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { getSetting } from "@/lib/settings";
import { cn, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Reviews" };

const PATH = "/admin/customers/reviews";

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("reviews.moderate");
  const params = await searchParams;
  const [{ rows, total, any, waiting, shown, page, size }, reviews] = await Promise.all([loadReviews(params), getSetting("reviews")]);
  const seesCustomers = access.permissions.has("customers.read");
  return (
    <Page title="Reviews" subtitle={shown.count ? `${pluralize(shown.count, "review")} in your shop, ${shown.average} stars on average.` : undefined} actions={<ReviewSettings reviews={reviews} />}>
      <Stack>
        {reviews.enabled ? null : <Banner tone="warn">Reviews are switched off. Customers don&apos;t see them, and can&apos;t write any.</Banner>}
        {any === 0 ? (
          <Card>
            <EmptyState icon={MessageSquareHeart} title="No reviews yet">
              Customers can review what they bought on the product page. You read every review first, and it shows in the shop once you say yes.
            </EmptyState>
          </Card>
        ) : (
          <Card flush>
            <IndexFilters
              tabs={[
                { label: "To check", value: "", count: waiting },
                { label: "In the shop", value: "approved" },
                { label: "Not shown", value: "rejected" },
                { label: "Spam", value: "spam" },
              ]}
              search="Search by product, name or text"
              filters={[{ param: "stars", label: "Stars", options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: pluralize(n, "star") })) }]}
            />
            {rows.length === 0 ? (
              <EmptyState title={params.view ? "Nothing here" : "All checked"}>{params.view ? "Try another tab, or fewer filters." : "New reviews wait here until you have read them."}</EmptyState>
            ) : (
              <ul className="border-t border-ad-line">
                {rows.map((r) => (
                  <Review key={r.id} review={r} seesCustomers={seesCustomers} />
                ))}
              </ul>
            )}
            <Pager path={PATH} params={params} page={page} size={size} total={total} />
          </Card>
        )}
      </Stack>
    </Page>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} of 5 stars`} className="inline-flex shrink-0">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={cn("size-4", n <= rating ? "fill-[#e0a100] text-[#e0a100]" : "text-[#c4c4c4]")} />
      ))}
    </span>
  );
}

function Review({ review: r, seesCustomers }: { review: ReviewRow; seesCustomers: boolean }) {
  const shown = r.status === "approved";
  return (
    <li className="grid gap-x-4 gap-y-3 border-b border-ad-line px-4 py-4 last:border-0 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]">
      <Thumb url={r.product.image} name={r.product.title} />
      <div className="grid min-w-0 content-start gap-2">
        <div>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <Stars rating={r.rating} />
            <a href={`/products/${r.product.slug}`} target="_blank" rel="noreferrer" className="text-ad-link hover:underline">
              {r.product.title}
            </a>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-ad-sub">
            <span className="font-medium text-ad-text">{r.author_name}</span>
            {r.is_verified_purchase ? (
              <span className="inline-flex items-center gap-1">
                <BadgeCheck aria-hidden className="size-3.5" />
                bought it here
              </span>
            ) : (
              <span>has no paid order for it</span>
            )}
            <span>{whenText(r.created_at)}</span>
            {seesCustomers && r.email ? <TextLink href={`/admin/customers/${encodeURIComponent(r.email.toLowerCase())}`}>See this customer</TextLink> : null}
          </p>
        </div>
        <div>
          {r.title ? <p className="break-words font-semibold">{r.title}</p> : null}
          <p className="whitespace-pre-line break-words">{r.body}</p>
        </div>
        {r.media.length ? <ReviewMedia media={r.media} name={r.author_name} /> : null}
        {shown ? <ReviewAnswer key={r.admin_reply} id={r.id} reply={r.admin_reply} name={r.author_name} /> : null}
      </div>
      <div className="flex flex-wrap items-start gap-2 sm:flex-col sm:items-stretch">
        {shown ? null : (
          <ActionButton variant={r.status === "pending" ? "primary" : "secondary"} action={setReviewStatusAction.bind(null, "approved", r.id)}>
            Show in shop
          </ActionButton>
        )}
        {r.status === "pending" || shown ? <ActionButton action={setReviewStatusAction.bind(null, "rejected", r.id)}>{shown ? "Hide" : "Don't show"}</ActionButton> : null}
        {r.status === "pending" ? (
          <ActionButton variant="quiet" action={setReviewStatusAction.bind(null, "spam", r.id)}>
            Spam
          </ActionButton>
        ) : (
          <ActionButton variant="quiet-critical" action={deleteReviewAction.bind(null, r.id)} confirm={{ title: "Delete this review?", text: "It's gone for good. The customer can write a new one.", button: "Delete", tone: "critical" }}>
            Delete
          </ActionButton>
        )}
      </div>
    </li>
  );
}
