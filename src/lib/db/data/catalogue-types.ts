/** Shapes used by the demo catalogue (catalogue-*.ts) and the installer that loads it. */

export type DemoCategory = {
  slug: string;
  name: string;
  tone: string;
  pattern: string;
  description: string;
  /** Picture (public path) shown on the category's plot. */
  image?: string;
  children?: { slug: string; name: string }[];
};

export type DemoVariant = {
  /** Shown to customers, e.g. "500 g" */
  t: string;
  /** Rupees */
  price: number;
  mrp: number;
  stock: number;
  /** Shipping weight in grams */
  g: number;
  /** Net content, used for "₹24 / 100 g" */
  amount?: number;
  unit?: "g" | "ml" | "pc";
};

export type DemoProduct = {
  slug: string;
  title: string;
  /** Other names people search for */
  aka?: string[];
  category: string;
  sub?: string;
  blurb: string;
  body: string;
  variants: DemoVariant[];
  ingredients?: string;
  allergens?: string;
  storage?: string;
  use?: string;
  origin?: string;
  diet?: string[];
  tags?: string[];
  attrs?: [string, string][];
  pairs?: string[];
  perishable?: boolean;
  featured?: boolean;
  /** Second picture (public path) after the main one */
  extraImages?: { url: string; alt: string }[];
};
