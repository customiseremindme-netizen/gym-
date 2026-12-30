"use client";

import { DIET_CHOICES, GST_RATES, USUAL_NUTRIENTS, type ProductDraft } from "@/lib/products/draft";
import type { ProductChoices } from "@/lib/admin/products";
import { Button } from "../ui/button";
import { CheckField, ChoiceField, SelectField, TagField, TextareaField, TextField } from "../ui/fields";
import { Fold, RowList } from "../ui/fold";
import { MarkdownField } from "../ui/markdown-field";
import { Banner } from "../ui/page";

type Props = { values: ProductDraft; set: (patch: Partial<ProductDraft>) => void; errors: Record<string, string>; choices: ProductChoices };

const some = (parts: (string | false | null | undefined)[], none: string) => parts.filter(Boolean).join(", ") || none;
const bad = (errors: Record<string, string>, fields: string[]) => Object.keys(errors).some((k) => fields.some((f) => k === f || k.startsWith(`${f}.`)));

/** Everything an Indian food label says, and what customers want to know before they buy. */
export function FactCards({ values, set, errors, choices }: Props) {
  const field = <K extends keyof ProductDraft & string>(name: K) => ({ value: values[name], onChange: (value: ProductDraft[K]) => set({ [name]: value } as Partial<ProductDraft>), error: errors[name] });
  const diets = [...new Set([...DIET_CHOICES, ...choices.dietary])];
  return (
    <>
      <Fold
        title="Ingredients and nutrition"
        summary={some([values.ingredients && "ingredients", values.allergens && "allergens", values.dietary_mark && "veg mark", values.dietary.length > 0 && "suitable for", values.nutrition.length > 0 && "nutrition table", values.fssai_license && "FSSAI licence"], "For food and drinks. Nothing filled in yet.")}
        invalid={bad(errors, ["ingredients", "allergens", "dietary_mark", "dietary", "nutrition", "nutrition_note", "fssai_license"])}
      >
        <TextareaField label="Ingredients" {...field("ingredients")} rows={2} maxLength={2000} placeholder="Organic turmeric (100%)" />
        <TextareaField label="Allergens" {...field("allergens")} rows={1} maxLength={1000} placeholder="Packed where nuts and sesame are packed too" />
        <ChoiceField
          inline
          label="Mark on the pack"
          value={values.dietary_mark}
          onChange={(dietary_mark) => set({ dietary_mark })}
          options={[
            { value: "", label: "None" },
            { value: "veg", label: "Vegetarian (green)" },
            { value: "non_veg", label: "Non-vegetarian (brown)" },
          ]}
        />
        <TagField label="Suitable for" {...field("dietary")} suggestions={diets} placeholder="Vegan, gluten-free …" max={20} />
        <RowList
          label="Nutrition table"
          rows={values.nutrition}
          onChange={(nutrition) => set({ nutrition })}
          blank={() => ({ nutrient: "", per_100g: "", per_serving: "", rda: "" })}
          addLabel="Add a row"
          removeLabel={(r) => `Remove ${r.nutrient || "this row"}`}
          heads={["Nutrient", "Per 100 g", "Per serving", "% of daily need"]}
          grid="grid-cols-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_6.5rem]"
          extra={
            values.nutrition.length === 0 ? (
              <Button variant="quiet" onClick={() => set({ nutrition: USUAL_NUTRIENTS.map((nutrient) => ({ nutrient, per_100g: "", per_serving: "", rda: "" })) })}>
                Start with the usual rows
              </Button>
            ) : undefined
          }
        >
          {(row, patch, i) => (
            <>
              <TextField className="max-sm:col-span-3" labelHidden label={`Nutrient, row ${i + 1}`} value={row.nutrient} onChange={(nutrient) => patch({ nutrient })} placeholder="Protein (g)" maxLength={60} />
              <TextField labelHidden label={`${row.nutrient || `Row ${i + 1}`} per 100 g`} value={row.per_100g} onChange={(per_100g) => patch({ per_100g })} placeholder="per 100 g" maxLength={40} />
              <TextField labelHidden label={`${row.nutrient || `Row ${i + 1}`} per serving`} value={row.per_serving} onChange={(per_serving) => patch({ per_serving })} placeholder="serving" maxLength={40} />
              <TextField labelHidden label={`${row.nutrient || `Row ${i + 1}`} in % of the daily need`} value={row.rda} onChange={(rda) => patch({ rda })} placeholder="%" maxLength={20} />
            </>
          )}
        </RowList>
        {values.nutrition.length ? <TextField label="Note under the table" {...field("nutrition_note")} maxLength={300} placeholder="Serving size 30 g. Approximate values." /> : null}
        <TextField className="sm:max-w-72" label="FSSAI licence number" {...field("fssai_license")} inputMode="numeric" maxLength={20} hint="14 digits. Leave empty to use the one of your shop." />
      </Fold>

      <Fold
        title="Use, storage and origin"
        summary={some([values.how_to_use && "how to use", values.storage_instructions && "storage", values.shelf_life && "shelf life", values.origin_place && values.origin_place, values.attributes.length > 0 && "more facts", values.also_known_as.length > 0 && "other names"], "Nothing filled in yet.")}
        invalid={bad(errors, ["how_to_use", "storage_instructions", "shelf_life", "origin_place", "country_of_origin", "manufacturer_info", "attributes", "also_known_as"])}
      >
        <MarkdownField label="How to use it" {...field("how_to_use")} rows={4} />
        <TextareaField label="How to store it" {...field("storage_instructions")} rows={2} maxLength={1000} placeholder="Keep in a dry, dark place. Close the pack well." />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Shelf life" {...field("shelf_life")} maxLength={200} placeholder="12 months from packing" />
          <CheckField className="self-end sm:pb-1.5" label="I've checked the shelf life" hint="It's only shown once this is ticked." value={values.shelf_life_approved} onChange={(shelf_life_approved) => set({ shelf_life_approved })} disabled={!values.shelf_life} />
          <TextField label="Grown or made in" {...field("origin_place")} maxLength={160} placeholder="Erode, Tamil Nadu" list="places" />
          <TextField label="Country of origin" {...field("country_of_origin")} maxLength={80} list="countries" hint="Needed by law on every pack" />
        </div>
        <datalist id="places">
          {choices.places.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <datalist id="countries">
          {choices.countries.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <TextareaField label="Made, packed or imported by" {...field("manufacturer_info")} rows={2} maxLength={600} placeholder="Name and full address, as printed on the pack" />
        <RowList
          label="More facts"
          hint="Shown in the details table, for example Grind: medium."
          rows={values.attributes}
          onChange={(attributes) => set({ attributes })}
          blank={() => ({ label: "", value: "" })}
          addLabel="Add a fact"
          removeLabel={(r) => `Remove ${r.label || "this fact"}`}
          max={30}
          grid="sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
        >
          {(row, patch, i) => (
            <>
              <TextField labelHidden label={`Name of fact ${i + 1}`} value={row.label} onChange={(label) => patch({ label })} placeholder="Grind" maxLength={60} />
              <TextField labelHidden label={`Value of ${row.label || `fact ${i + 1}`}`} value={row.value} onChange={(value) => patch({ value })} placeholder="Medium" maxLength={300} />
            </>
          )}
        </RowList>
        <TagField label="Also known as" {...field("also_known_as")} max={20} placeholder="Haldi, manjal" hint="Other names people search for, in any language." />
      </Fold>

      <Fold
        title="Claims and certificates"
        summary={some([values.claims.length > 0 && values.claims.map((c) => c.label).filter(Boolean).slice(0, 3).join(", "), values.certifications.length > 0 && values.certifications.map((c) => c.name).filter(Boolean).slice(0, 3).join(", ")], "Nothing filled in yet.")}
        invalid={bad(errors, ["claims", "certifications"])}
      >
        <Banner tone="info">Food sold as organic in India needs a certificate (NPOP or PGS-India) and the Jaivik Bharat logo. A line shows in the shop only once you tick that you can prove it.</Banner>
        <RowList
          label="Claims"
          rows={values.claims}
          onChange={(claims) => set({ claims })}
          blank={() => ({ label: "", approved: false })}
          addLabel="Add a claim"
          removeLabel={(r) => `Remove ${r.label || "this claim"}`}
          max={20}
          grid="sm:grid-cols-[minmax(0,1fr)_11rem]"
        >
          {(row, patch, i) => (
            <>
              <TextField labelHidden label={`Claim ${i + 1}`} value={row.label} onChange={(label) => patch({ label })} placeholder="Stone-ground, no added sugar …" maxLength={80} />
              <CheckField className="self-center" label="I can prove this" value={row.approved} onChange={(approved) => patch({ approved })} />
            </>
          )}
        </RowList>
        <RowList
          label="Certificates"
          rows={values.certifications}
          onChange={(certifications) => set({ certifications })}
          blank={() => ({ name: "", number: "", approved: false })}
          addLabel="Add a certificate"
          removeLabel={(r) => `Remove ${r.name || "this certificate"}`}
          max={20}
          grid="sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_11rem]"
        >
          {(row, patch, i) => (
            <>
              <TextField labelHidden label={`Certificate ${i + 1}`} value={row.name} onChange={(name) => patch({ name })} placeholder="NPOP organic certificate" maxLength={100} />
              <TextField labelHidden label={`Number of ${row.name || `certificate ${i + 1}`}`} value={row.number} onChange={(number) => patch({ number })} placeholder="Certificate number" maxLength={80} />
              <CheckField className="self-center" label="I hold it, and it's valid" value={row.approved} onChange={(approved) => patch({ approved })} />
            </>
          )}
        </RowList>
      </Fold>

      <Fold title="Tax" summary={some([values.hsn_code && `HSN ${values.hsn_code}`, values.gst_rate !== "" && `${values.gst_rate}% GST`], "HSN code and GST rate. Not set yet.")} invalid={bad(errors, ["hsn_code", "gst_rate"])} defaultOpen={!values.hsn_code || values.gst_rate === ""}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="HSN code" {...field("hsn_code")} inputMode="numeric" maxLength={10} hint="4, 6 or 8 digits. Printed on the invoice." />
          <SelectField label="GST rate" {...field("gst_rate")} options={GST_RATES} hint="Your prices include this tax. Your accountant knows the right rate." />
        </div>
      </Fold>
    </>
  );
}
