import type { Metadata } from "next";
import { UnsubscribeForm } from "@/components/content/unsubscribe-form";
import { PageTitle } from "@/components/content/page-title";

export const metadata: Metadata = { title: "Stop our news emails", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <>
      <PageTitle title="No more news from us?" text={typeof token === "string" ? "You'll still get emails about your own orders." : "This link isn't complete. Please use the one at the bottom of our email."} />
      {typeof token === "string" ? (
        <div className="wrap-site mt-8">
          <UnsubscribeForm token={token} />
        </div>
      ) : null}
    </>
  );
}
