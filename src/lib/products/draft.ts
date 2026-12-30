import { emptyPack, type OptionDraft, type PackDraft } from "./packs";

/** A product as it is edited in the admin. Amounts are rupees as typed; empty texts mean "not given". */

export type PictureDraft = {
  key: string;
  id: string | null;
  url: string;
  alt: string;
  /** "cutout": the product without background, standing on the coloured ground. "photo": fills the frame. */
  kind: "photo" | "cutout";
  width: number | null;
  height: number | null;
  /** Key of the only pack this picture is for ("" = every pack). */
  pack: string;
};

export type NutritionDraft = { nutrient: string; per_100g: string; per_serving: string; rda: string };
export type ClaimDraft = { label: string; approved: boolean };
export type CertificateDraft = { name: string; number: string; approved: boolean };
export type FactDraft = { label: string; value: string };

export type ProductStatus = "draft" | "published" | "archived";

export type ProductDraft = {
  title: string;
  slug: string;
  status: ProductStatus;
  short_description: string;
  description_md: string;
  category_id: string;
  vendor: string;
  product_type: string;
  tags: string[];
  /** Hand-picked collections. */
  collections: string[];
  options: OptionDraft[];
  packs: PackDraft[];
  pictures: PictureDraft[];
  also_known_as: string[];
  ingredients: string;
  allergens: string;
  dietary_mark: "" | "veg" | "non_veg";
  dietary: string[];
  nutrition: NutritionDraft[];
  nutrition_note: string;
  claims: ClaimDraft[];
  certifications: CertificateDraft[];
  attributes: FactDraft[];
  storage_instructions: string;
  how_to_use: string;
  shelf_life: string;
  shelf_life_approved: boolean;
  origin_place: string;
  country_of_origin: string;
  manufacturer_info: string;
  fssai_license: string;
  hsn_code: string;
  gst_rate: string;
  is_featured: boolean;
  is_perishable: boolean;
  pairs_with: string[];
  seo_title: string;
  seo_description: string;
};

export const OPTION_NAMES = ["Pack size", "Flavour", "Scent", "Size", "Colour", "Grind", "Grade", "Type"];

/** Offered as "suitable for" next to whatever is used in the shop already. */
export const DIET_CHOICES = ["Vegan", "Gluten-free", "Dairy-free", "Nut-free", "No added sugar", "High in protein", "High in fibre", "Jain", "Fasting (vrat)"];

/** The rows a nutrition table on an Indian food label has. */
export const USUAL_NUTRIENTS = ["Energy (kcal)", "Protein (g)", "Carbohydrate (g)", "Total sugars (g)", "Added sugars (g)", "Total fat (g)", "Saturated fat (g)", "Trans fat (g)", "Sodium (mg)"];

export const GST_RATES = [
  { value: "", label: "Not set" },
  { value: "0", label: "0% (no GST)" },
  { value: "5", label: "5%" },
  { value: "18", label: "18%" },
  { value: "40", label: "40%" },
  { value: "3", label: "3%" },
  { value: "12", label: "12%" },
  { value: "28", label: "28%" },
];

export const STATUS_LABELS: Record<ProductStatus, string> = { published: "Active", draft: "Draft", archived: "Archived" };

export function blankProduct(): ProductDraft {
  return {
    title: "",
    slug: "",
    status: "published",
    short_description: "",
    description_md: "",
    category_id: "",
    vendor: "",
    product_type: "",
    tags: [],
    collections: [],
    options: [{ key: "size", name: "Pack size", values: [{ key: "first", text: "" }] }],
    packs: [emptyPack("first", ["first"])],
    pictures: [],
    also_known_as: [],
    ingredients: "",
    allergens: "",
    dietary_mark: "",
    dietary: [],
    nutrition: [],
    nutrition_note: "",
    claims: [],
    certifications: [],
    attributes: [],
    storage_instructions: "",
    how_to_use: "",
    shelf_life: "",
    shelf_life_approved: false,
    origin_place: "",
    country_of_origin: "India",
    manufacturer_info: "",
    fssai_license: "",
    hsn_code: "",
    gst_rate: "",
    is_featured: false,
    is_perishable: false,
    pairs_with: [],
    seo_title: "",
    seo_description: "",
  };
}

/** What a certificate number, licence or HSN code should look like. */
export const HSN = /^\d{4}(\d{2}(\d{2})?)?$/;
export const FSSAI = /^\d{14}$/;
