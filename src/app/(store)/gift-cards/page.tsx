import type { Metadata } from "next";
import { GiftCardCheck } from "@/components/content/gift-card-check";
import { PageTitle } from "@/components/content/page-title";

export const metadata: Metadata = { title: "Gift card balance", description: "See what is left on your gift card.", alternates: { canonical: "/gift-cards" } };

export default function GiftCardsPage() {
  return (
    <>
      <PageTitle title="What's left on my gift card?" text="You can use a card for several orders until it is empty." />
      <div className="wrap-site mt-8">
        <div className="max-w-lg">
          <GiftCardCheck />
        </div>
      </div>
    </>
  );
}
