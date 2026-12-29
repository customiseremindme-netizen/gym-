import type { ReactNode } from "react";
import type { Product } from "@/lib/data/catalog";
import { Markdown } from "@/components/ui/markdown";
import { SectionHeading } from "@/components/ui/section-heading";

/** The veg or non-veg mark printed on food packs in India (green dot, brown triangle). */
export function DietaryMark({ mark }: { mark: string | null }) {
  if (mark !== "veg" && mark !== "non_veg") return null;
  const veg = mark === "veg";
  return (
    <svg role="img" aria-label={veg ? "Vegetarian" : "Non-vegetarian"} viewBox="0 0 20 20" className="size-5 shrink-0">
      <rect x="1.5" y="1.5" width="17" height="17" fill="#fff" stroke={veg ? "#0b7a2b" : "#8a2f12"} strokeWidth="2" />
      {veg ? <circle cx="10" cy="10" r="4.6" fill="#0b7a2b" /> : <path d="M10 5.2 15 14H5Z" fill="#8a2f12" />}
    </svg>
  );
}

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-1.5 border-b border-line py-5 sm:grid-cols-[10rem_1fr]">
      <h3 className="narrow text-lg font-bold">{title}</h3>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Everything known about the product. A row appears only when there is something to say. */
export function Facts({ product, sellerName }: { product: Product; sellerName: string }) {
  const table = product.nutrition;
  const perServing = table.some((r) => r.per_serving);
  const rda = table.some((r) => r.rda);
  const small: [string, string | null][] = [
    ...product.attributes.map((a): [string, string] => [a.label, a.value]),
    ["Brand", product.vendor && product.vendor !== sellerName ? product.vendor : null],
    ["Shelf life", product.shelfLife],
    ["Grown or made in", product.originPlace],
    ["Country of origin", product.countryOfOrigin],
    ["Made or packed by", product.manufacturerInfo],
    ["FSSAI licence", product.fssaiLicense],
  ];
  const details = small.filter((d): d is [string, string] => !!d[1]);
  return (
    <section className="wrap-site mt-16 grid gap-8 lg:mt-20 lg:grid-cols-[1fr_1.25fr] lg:gap-16">
      <div>
        <SectionHeading>What&apos;s in it, and where it&apos;s from</SectionHeading>
        {product.descriptionMd ? <Markdown text={product.descriptionMd} className="mt-5 max-w-prose text-lg" /> : null}
      </div>
      <div className="border-t border-line lg:mt-2">
        {product.ingredients ? (
          <Row title="Ingredients">
            <p>{product.ingredients}</p>
          </Row>
        ) : null}
        {product.allergens ? (
          <Row title="Allergens">
            <p className="font-semibold text-ink">{product.allergens}</p>
          </Row>
        ) : null}
        {table.length ? (
          <Row title="Nutrition">
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-80 text-left">
                <thead className="border-b-2 border-ink text-sm text-ink">
                  <tr>
                    <th scope="col" className="py-1.5 pr-4 font-semibold">
                      Approximate values
                    </th>
                    <th scope="col" className="py-1.5 pr-4 text-right font-semibold">
                      Per 100 g
                    </th>
                    {perServing ? (
                      <th scope="col" className="py-1.5 pr-4 text-right font-semibold">
                        Per serving
                      </th>
                    ) : null}
                    {rda ? (
                      <th scope="col" className="py-1.5 text-right font-semibold">
                        % RDA
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {table.map((r) => (
                    <tr key={r.nutrient}>
                      <th scope="row" className="py-1.5 pr-4 font-normal">
                        {r.nutrient}
                      </th>
                      <td className="py-1.5 pr-4 text-right tabular-nums">{r.per_100g}</td>
                      {perServing ? <td className="py-1.5 pr-4 text-right tabular-nums">{r.per_serving}</td> : null}
                      {rda ? <td className="py-1.5 text-right tabular-nums">{r.rda}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {product.nutritionNote ? <p className="mt-2 text-sm text-muted">{product.nutritionNote}</p> : null}
          </Row>
        ) : null}
        {product.howToUse ? (
          <Row title="How to use it">
            <Markdown text={product.howToUse} />
          </Row>
        ) : null}
        {product.storage ? (
          <Row title="Keeping it fresh">
            <Markdown text={product.storage} />
          </Row>
        ) : null}
        {product.certifications.length ? (
          <Row title="Certificates">
            <ul className="space-y-1">
              {product.certifications.map((c) => (
                <li key={c.name + c.number}>
                  <span className="font-semibold text-ink">{c.name}</span>
                  {c.number ? <span className="tabular-nums">, no. {c.number}</span> : null}
                </li>
              ))}
            </ul>
          </Row>
        ) : null}
        {details.length ? (
          <Row title="Details">
            <dl className="divide-y divide-line">
              {details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-6 py-1.5 first:pt-0">
                  <dt className="text-muted">{k}</dt>
                  <dd className="whitespace-pre-line text-right text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Row>
        ) : null}
      </div>
    </section>
  );
}
