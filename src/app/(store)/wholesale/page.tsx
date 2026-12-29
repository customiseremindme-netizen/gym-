import type { Metadata } from "next";
import { getCategoryTree } from "@/lib/data/catalog";
import { WholesaleForm } from "@/components/content/wholesale-form";
import { PageTitle } from "@/components/content/page-title";
import { Plot } from "@/components/ui/plot";

export const metadata: Metadata = { title: "Wholesale", description: "Organic staples, spices and more in larger quantities for shops, cafés, offices and gifting.", alternates: { canonical: "/wholesale" } };

const STEPS = [
  ["Tell us what you need", "Products, pack sizes and roughly how much."],
  ["We send you prices", "By email, with delivery to your city."],
  ["Try a small order first", "Then we agree how often you'd like it."],
] as const;

export default async function WholesalePage() {
  const categories = await getCategoryTree();
  return (
    <>
      <PageTitle title="Buying for your business?" text="Shops, cafés, offices and gifting: tell us what you need and we'll send you our prices for larger quantities." />
      <div className="wrap-site mt-9 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <WholesaleForm categories={categories.map((c) => c.name)} />
        <aside className="space-y-2 lg:order-last">
          {STEPS.map(([title, text], i) => (
            <Plot key={title} tone={(["mustard", "leaf", "groundnut"] as const)[i]!} pattern={(["dots", "rows", "terrace"] as const)[i]!} className="p-6">
              <h2 className="display-md text-2xl">
                {i + 1}. {title}
              </h2>
              <p className="mt-1">{text}</p>
            </Plot>
          ))}
        </aside>
      </div>
    </>
  );
}
