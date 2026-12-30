import { z } from "zod";
import { couriersSchema } from "@/lib/shipping/couriers";
import { emailSchema, linkSchema } from "@/lib/validation/common";

/**
 * Typed shapes for every row in the `settings` table, with safe defaults.
 * Unknown/invalid stored values fall back to these defaults, so a bad edit
 * can never crash the storefront.
 */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #14241B");
const navLink = z.object({ label: z.string().trim().min(1, "Write a name, or remove the line").max(40), href: linkSchema.min(1, "Choose where it leads") });
const optionalUrl = z.union([z.literal(""), z.url("Paste the full address, starting with https://").max(300)]).default("");
const templateName = z
  .string()
  .trim()
  .max(60)
  .regex(/^[a-z0-9_]*$/, "Use the template name exactly as in WhatsApp Manager (lowercase, digits, _)")
  .default("");

/** Used until the owner types the real name in Settings. */
export const PLACEHOLDER_NAME = "Organic Store";

export const settingsSchemas = {
  store: z.object({
    name: z.string().trim().min(1, "Enter your store name").max(80).default(PLACEHOLDER_NAME),
    legal_name: z.string().trim().max(160).default(""),
    tagline: z.string().trim().max(120).default("Everything organic, in one basket"),
    email: z.union([emailSchema, z.literal("")]).default(""),
    phone: z.string().trim().max(20).default(""),
    whatsapp: z.string().trim().max(20).default(""),
    address_lines: z.array(z.string().trim().max(160)).max(6).default([]),
    city: z.string().trim().max(80).default(""),
    state: z.string().trim().max(80).default("Tamil Nadu"),
    pincode: z.string().trim().max(10).default(""),
    country: z.string().trim().max(60).default("India"),
    fssai_license: z.string().trim().max(40).default(""),
    business_hours: z.string().trim().max(160).default(""),
    /** Letters before every order number, e.g. ORD-1001. */
    order_prefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,8}$/, "Use 2 to 8 letters or numbers")
      .default("ORD"),
  }),
  brand: z.object({
    /** Empty = the store name is set as a wordmark. */
    logo_url: z.string().trim().max(500).default(""),
    logo_width: z.number().int().positive().default(400),
    logo_height: z.number().int().positive().default(100),
    logo_alt: z.string().trim().max(160).default(""),
    favicon_url: z.string().trim().max(500).default(""),
  }),
  theme: z.object({
    /** Text and dark areas. */
    ink: hex.default("#14241B"),
    /** Buttons and highlights. */
    accent: hex.default("#FFC52E"),
    /** Links, prices and small marks. */
    leaf: hex.default("#1F6B3A"),
    corners: z.enum(["square", "soft", "round"]).default("square"),
  }),
  seo: z.object({
    site_title: z.string().trim().max(120).default(""),
    title_template: z.string().trim().max(60).default(""),
    description: z
      .string()
      .trim()
      .max(300)
      .default("Shop organic vegetables, grains, spices, oils, snacks, personal care and home care, delivered to your door."),
    og_image_url: z.string().trim().max(500).default(""),
    allow_indexing: z.boolean().default(true),
  }),
  social: z.object({
    instagram_url: optionalUrl,
    facebook_url: optionalUrl,
    youtube_url: optionalUrl,
    whatsapp_number: z.string().trim().max(20).default(""),
    /** Floating "Chat on WhatsApp" button on the website. */
    whatsapp_button: z.boolean().default(true),
  }),
  announcement: z.object({
    enabled: z.boolean().default(true),
    messages: z.array(z.object({ text: z.string().trim().min(1, "Write a text, or remove the line").max(120), href: linkSchema.default("") })).max(5).default([]),
  }),
  navigation: z.object({
    header: z.array(navLink).max(8).default([]),
    footer: z.array(z.object({ title: z.string().trim().min(1, "Give the column a title").max(40), links: z.array(navLink).max(10) })).max(4).default([]),
  }),
  footer: z.object({
    blurb: z.string().trim().max(300).default(""),
    note: z.string().trim().max(300).default(""),
  }),
  /** Shown on every product page. */
  product_page: z.object({
    show_unit_price: z.boolean().default(true),
    show_batch: z.boolean().default(true),
    points: z.array(z.object({ icon: z.string().max(30), text: z.string().trim().min(1, "Write a text, or remove the line").max(80) })).max(4).default([]),
    delivery_returns_md: z.string().max(4000).default(""),
  }),
  launch: z.object({
    /** Off = the website shows a "store in setup" line and stays out of search engines. */
    live: z.boolean().default(false),
  }),
  checkout: z.object({
    online_payments_enabled: z.boolean().default(true),
    /** PhonePe Payment Gateway (needs PHONEPE_* settings in Hostinger). */
    phonepe_enabled: z.boolean().default(true),
    /** Pay directly to the shop's own UPI ID (Google Pay / PhonePe Business); staff confirm receipt. */
    upi_enabled: z.boolean().default(false),
    upi_id: z
      .string()
      .trim()
      .max(80)
      .refine((v) => v === "" || /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/.test(v), "Enter a UPI ID like yourname@okaxis")
      .default(""),
    upi_payee_name: z.string().trim().max(60).default(""),
    upi_hold_hours: z.number().int().min(1).max(72).default(48),
    cod_enabled: z.boolean().default(true),
    cod_fee_paise: z.number().int().min(0).default(0),
    cod_max_order_paise: z.number().int().min(0).nullable().default(null),
    guest_checkout_enabled: z.boolean().default(true),
    reservation_minutes: z.number().int().min(10).max(120).default(30),
    min_order_paise: z.number().int().min(0).default(0),
    max_quantity_per_item: z.number().int().min(1).max(99).default(10),
  }),
  /** Day and time slots for areas that offer them (switch on per delivery area). */
  delivery: z.object({
    slots: z.array(z.string().trim().min(1).max(40)).max(8).default(["7 am to 10 am", "5 pm to 8 pm"]),
    /** First day a customer can pick, counted from today. */
    lead_days: z.number().int().min(0).max(14).default(1),
    days_ahead: z.number().int().min(1).max(21).default(6),
    /** Orders after this hour count from the next day (24-hour clock). */
    cutoff_hour: z.number().int().min(0).max(23).default(18),
    /** 0 = Sunday … 6 = Saturday */
    closed_weekdays: z.array(z.number().int().min(0).max(6)).max(6).default([]),
  }),
  returns: z.object({
    enabled: z.boolean().default(true),
    window_days: z.number().int().min(0).max(60).default(7),
    fresh_window_days: z.number().int().min(0).max(10).default(1),
    reasons: z
      .array(z.string().trim().min(2).max(60))
      .min(1)
      .max(12)
      .default(["Damaged in delivery", "Wrong item received", "Item missing", "Quality not as expected", "Past its best-before date", "Something else"]),
  }),
  /** Reminder email to customers who agreed to it and left before paying. */
  abandoned: z.object({
    enabled: z.boolean().default(false),
    delay_hours: z.number().int().min(1).max(72).default(4),
    discount_code: z.string().trim().toUpperCase().max(32).default(""),
  }),
  tax: z.object({
    gst_registered: z.boolean().default(false),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => v === "" || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), "Enter a valid 15-character GSTIN")
      .default(""),
    legal_name: z.string().trim().max(160).default(""),
    prices_include_tax: z.boolean().default(true),
    seller_state: z.string().trim().max(80).default("Tamil Nadu"),
    invoice_footer: z.string().trim().max(400).default(""),
  }),
  shipping: z.object({
    enabled: z.boolean().default(true),
    origin_pincode: z.string().trim().max(6).default(""),
    packaging_weight_grams: z.number().int().min(0).max(20000).default(0),
    blocked_pincodes: z.array(z.string().regex(/^\d{6}$/)).max(5000).default([]),
    checkout_note: z.string().trim().max(300).default(""),
    couriers: couriersSchema,
  }),
  maintenance: z.object({
    enabled: z.boolean().default(false),
    message: z.string().trim().max(300).default("We're making a few improvements. Please check back soon."),
  }),
  reviews: z.object({
    enabled: z.boolean().default(true),
    require_verified_purchase: z.boolean().default(false),
    allow_photos: z.boolean().default(true),
    allow_video: z.boolean().default(true),
  }),
  newsletter: z.object({
    enabled: z.boolean().default(true),
    consent_text: z
      .string()
      .trim()
      .max(300)
      .default("Email me news and offers. I can unsubscribe at any time."),
  }),
  /** Visitor statistics tools (optional). */
  tracking: z.object({
    ga4_id: z.string().trim().regex(/^(G-[A-Z0-9]{4,15})?$/, "Looks like G-XXXXXXXXXX").default(""),
    meta_pixel_id: z.string().trim().regex(/^(\d{8,20})?$/, "Numbers only").default(""),
    google_site_verification: z.string().trim().max(120).default(""),
  }),
  notifications: z.object({
    /** Empty = the store name. */
    from_name: z.string().trim().max(80).default(""),
    reply_to: z.union([emailSchema, z.literal("")]).default(""),
    admin_recipients: z.array(emailSchema).max(10).default([]),
    notify_admin_new_order: z.boolean().default(true),
    notify_admin_returns: z.boolean().default(true),
    /** Attach the PDF invoice to the "payment confirmed" email and email it when cash on delivery is collected. */
    send_invoice: z.boolean().default(true),
    whatsapp_enabled: z.boolean().default(false),
    /** Language code of the approved WhatsApp templates (e.g. en, en_US, ta). */
    whatsapp_language: z.string().trim().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "Use a code like en, en_US or ta").default("en"),
    /** Approved WhatsApp template name per order event; empty = don't send that one. */
    whatsapp_tpl_order_placed: templateName,
    whatsapp_tpl_payment_confirmed: templateName,
    whatsapp_tpl_order_shipped: templateName,
    whatsapp_tpl_order_delivered: templateName,
    whatsapp_tpl_order_cancelled: templateName,
    /** Shop staff mobile numbers that get a WhatsApp message for every new order. */
    whatsapp_admin_numbers: z
      .array(z.string().trim().regex(/^(\+?91[\s-]?)?[6-9]\d{9}$/, "Use a 10-digit Indian mobile number, e.g. 9876543210"))
      .max(5)
      .default([]),
    /** Approved "Authentication" template for sign-in codes; empty = mobile sign-in is off. */
    whatsapp_tpl_login_code: templateName,
    whatsapp_tpl_admin_new_order: templateName,
    templates: z
      .record(
        z.string(),
        z.object({
          enabled: z.boolean().default(true),
          subject: z.string().trim().max(200),
          intro: z.string().trim().max(1000),
        }),
      )
      .default({}),
  }),
  security: z.object({
    /** Staff must use two-step sign-in (authenticator app) before the dashboard opens. */
    require_staff_two_step: z.boolean().default(true),
    /** Hours a staff sign-in lasts before signing in again. */
    staff_session_hours: z.number().int().min(1).max(168).default(12),
  }),
  shiprocket: z.object({
    enabled: z.boolean().default(false),
    pickup_location: z.string().trim().max(120).default(""),
    default_length_cm: z.number().min(1).max(200).default(20),
    default_breadth_cm: z.number().min(1).max(200).default(15),
    default_height_cm: z.number().min(1).max(200).default(5),
  }),
} as const;

export type SettingsKey = keyof typeof settingsSchemas;
export type SettingsValue<K extends SettingsKey> = z.output<(typeof settingsSchemas)[K]>;
export type AllSettings = { [K in SettingsKey]: SettingsValue<K> };

/** Everything except keys that hold private details (staff numbers, integrations, rules). */
export const PUBLIC_SETTINGS = [
  "store",
  "brand",
  "theme",
  "seo",
  "social",
  "announcement",
  "navigation",
  "footer",
  "product_page",
  "launch",
  "checkout",
  "delivery",
  "returns",
  "tax",
  "shipping",
  "maintenance",
  "reviews",
  "newsletter",
  "tracking",
] as const satisfies readonly SettingsKey[];

/** Parses a stored value, merging over defaults and dropping invalid fields. */
export function parseSetting<K extends SettingsKey>(key: K, raw: unknown): SettingsValue<K> {
  const schema = settingsSchemas[key] as unknown as z.ZodType<SettingsValue<K>>;
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const full = schema.safeParse(input);
  if (full.success) return full.data;
  // Retry field-by-field: keep valid fields, fall back to defaults for the rest.
  const cleaned: Record<string, unknown> = { ...input };
  for (const issue of full.error.issues) {
    const top = issue.path[0];
    if (typeof top === "string") delete cleaned[top];
  }
  const retry = schema.safeParse(cleaned);
  return retry.success ? retry.data : (schema.parse({}) as SettingsValue<K>);
}

export function defaultSettings(): AllSettings {
  const out = {} as Record<string, unknown>;
  for (const key of Object.keys(settingsSchemas) as SettingsKey[]) {
    out[key] = parseSetting(key, {});
  }
  return out as AllSettings;
}
