import type { Metadata } from "next";
import Link from "next/link";
import { ORDER_NUMBER } from "@/lib/orders/view";
import { TrackForm } from "@/components/orders/track-form";

export const metadata: Metadata = { title: "Track your order", alternates: { canonical: "/track-order" }, robots: { index: false, follow: true } };

export default async function TrackOrderPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  const number = typeof order === "string" ? order.toUpperCase() : "";
  return (
    <div className="wrap-site pt-8 lg:pt-12">
      <div className="max-w-3xl">
        <h1 className="display text-[2.6rem] sm:text-6xl">Where is my order?</h1>
        <p className="mb-8 mt-4 text-lg">
          Have an account?{" "}
          <Link href="/account/orders" className="font-semibold text-leaf underline underline-offset-4">
            See all your orders
          </Link>
        </p>
        <TrackForm orderNumber={ORDER_NUMBER.test(number) ? number : ""} />
      </div>
    </div>
  );
}
