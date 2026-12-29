import { BadgeCheck } from "lucide-react";
import type { PublicReview } from "@/lib/data/reviews";
import { reviewStats } from "@/lib/data/reviews";
import type { PublicSettings } from "@/lib/settings";
import { formatDate, pluralize } from "@/lib/utils";
import { Stars } from "@/components/ui/rating";
import { SectionHeading } from "@/components/ui/section-heading";
import { LinkButton } from "@/components/ui/button";
import { ReviewForm } from "./review-form";
import { ReviewPhotos } from "./review-photos";

/** Reviews by real buyers. Without any, one line asks for the first. */
export function Reviews({ productId, productSlug, productTitle, reviews, settings, viewer }: { productId: string; productSlug: string; productTitle: string; reviews: PublicReview[]; settings: PublicSettings["reviews"]; viewer: { name: string; canReview: boolean; why: string | null } | null }) {
  if (!settings.enabled) return null;
  const stats = reviewStats(reviews);
  const write = viewer?.canReview ? (
    <ReviewForm productId={productId} productTitle={productTitle} name={viewer.name} photosAllowed={settings.allow_photos} videoAllowed={settings.allow_video} />
  ) : viewer ? (
    <p className="text-[0.95rem] text-muted">{viewer.why}</p>
  ) : (
    <LinkButton variant="outline" href={`/login?next=${encodeURIComponent(`/products/${productSlug}#write-review`)}`}>
      Sign in to review
    </LinkButton>
  );

  return (
    <section id="reviews" className="wrap-site mt-16 scroll-mt-32 lg:mt-20">
      <div className="grid gap-8 border-t border-line pt-10 lg:grid-cols-[18rem_1fr] lg:gap-14">
        <div>
          <SectionHeading>Reviews</SectionHeading>
          {stats ? (
            <>
              <p className="mt-4 flex items-center gap-3">
                <span className="display text-5xl text-ink">{stats.average}</span>
                <span>
                  <Stars value={stats.average} className="text-lg" />
                  <span className="block text-sm text-muted">{pluralize(stats.count, "review")}</span>
                </span>
              </p>
              <ul className="mt-4 space-y-1" aria-label="How the ratings are spread">
                {stats.distribution.map((n, i) => (
                  <li key={i} className="flex items-center gap-3 text-sm">
                    <span className="w-14 text-muted">{pluralize(5 - i, "star")}</span>
                    <span aria-hidden className="h-2 flex-1 bg-wash">
                      <span className="block h-full bg-[#d98b00]" style={{ width: `${(n / stats.count) * 100}%` }} />
                    </span>
                    <span className="w-6 text-right tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <div className="mt-6">{write}</div>
        </div>
        {reviews.length ? (
          <ul className="divide-y divide-line">
            {reviews.slice(0, 30).map((r) => (
              <li key={r.id} className="py-6 first:pt-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Stars value={r.rating} />
                  {r.title ? <h3 className="font-semibold">{r.title}</h3> : null}
                </div>
                <p className="mt-2 max-w-prose whitespace-pre-line text-ink">{r.body}</p>
                <ReviewPhotos media={r.media} author={r.author_name} />
                <p className="mt-2.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                  <span className="font-semibold text-body">{r.author_name}</span>
                  <span>{formatDate(r.created_at)}</span>
                  {r.is_verified_purchase ? (
                    <span className="inline-flex items-center gap-1 text-good">
                      <BadgeCheck aria-hidden className="size-4" /> Bought here
                    </span>
                  ) : null}
                </p>
                {r.admin_reply ? (
                  <div className="box mt-3 max-w-prose bg-wash px-4 py-3 text-[0.95rem]">
                    <p className="font-semibold text-ink">Our reply</p>
                    <p className="whitespace-pre-line">{r.admin_reply}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="self-center text-lg text-muted">
            Nobody has reviewed this yet. {settings.require_verified_purchase ? "Reviews come only from people who bought it here." : null}
          </p>
        )}
      </div>
    </section>
  );
}
