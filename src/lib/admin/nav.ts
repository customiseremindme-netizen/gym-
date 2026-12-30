import type { Permission } from "@/lib/auth/permissions";

export type AdminNavChild = { href: string; label: string; permission?: Permission };
export type AdminNavItem = { href: string; label: string; icon: string; permission: Permission; children?: AdminNavChild[]; badge?: "orders" };

/** Dashboard menu. Items are hidden when the staff member lacks the permission (and the pages re-check it). */
export const ADMIN_NAV: AdminNavItem[] = [
  { href: "/admin", label: "Home", icon: "home", permission: "dashboard.view" },
  {
    href: "/admin/orders",
    label: "Orders",
    icon: "orders",
    permission: "orders.read",
    badge: "orders",
    children: [
      { href: "/admin/orders/returns", label: "Returns" },
      { href: "/admin/orders/abandoned", label: "Abandoned checkouts" },
    ],
  },
  {
    href: "/admin/products",
    label: "Products",
    icon: "products",
    permission: "products.read",
    children: [
      { href: "/admin/products/collections", label: "Collections" },
      { href: "/admin/products/categories", label: "Categories" },
      { href: "/admin/products/inventory", label: "Inventory", permission: "inventory.read" },
      { href: "/admin/products/gift-cards", label: "Gift cards", permission: "giftcards.write" },
    ],
  },
  {
    href: "/admin/customers",
    label: "Customers",
    icon: "customers",
    permission: "customers.read",
    children: [
      { href: "/admin/customers/messages", label: "Messages" },
      { href: "/admin/customers/wholesale", label: "Wholesale enquiries" },
      { href: "/admin/customers/reviews", label: "Reviews", permission: "reviews.moderate" },
      { href: "/admin/customers/subscribers", label: "Subscribers", permission: "marketing.write" },
    ],
  },
  { href: "/admin/discounts", label: "Discounts", icon: "discounts", permission: "marketing.write" },
  {
    href: "/admin/content",
    label: "Content",
    icon: "content",
    permission: "content.write",
    children: [
      { href: "/admin/content/pages", label: "Pages and policies" },
      { href: "/admin/content/recipes", label: "Recipes" },
      { href: "/admin/content/journal", label: "Journal" },
      { href: "/admin/content/faqs", label: "FAQs" },
      { href: "/admin/content/files", label: "Files" },
    ],
  },
  {
    href: "/admin/analytics",
    label: "Analytics",
    icon: "analytics",
    permission: "reports.view",
    children: [
      { href: "/admin/analytics/reports", label: "Reports" },
      { href: "/admin/analytics/live", label: "Live view" },
    ],
  },
  {
    href: "/admin/store",
    label: "Online store",
    icon: "store",
    permission: "content.write",
    children: [
      { href: "/admin/store/editor", label: "Homepage editor" },
      { href: "/admin/store/navigation", label: "Menus" },
      { href: "/admin/store/product-page", label: "Product page" },
      { href: "/admin/store/redirects", label: "Redirects" },
    ],
  },
];

export const SETTINGS_NAV: { href: string; label: string; icon: string; permission: Permission; hint: string }[] = [
  { href: "/admin/settings/general", label: "Store details", icon: "store", permission: "settings.write", hint: "Name, contact details, order numbers" },
  { href: "/admin/settings/brand", label: "Brand and look", icon: "brand", permission: "settings.write", hint: "Logo, colours, corners" },
  { href: "/admin/settings/payments", label: "Payments", icon: "payments", permission: "settings.write", hint: "Cards, UPI, cash on delivery" },
  { href: "/admin/settings/checkout", label: "Checkout", icon: "checkout", permission: "settings.write", hint: "Guests, limits, reminders" },
  { href: "/admin/settings/shipping", label: "Shipping and delivery", icon: "shipping", permission: "shipping.write", hint: "Areas, rates, delivery slots" },
  { href: "/admin/settings/returns", label: "Returns", icon: "returns", permission: "settings.write", hint: "Windows and reasons" },
  { href: "/admin/settings/taxes", label: "Taxes", icon: "taxes", permission: "settings.write", hint: "GST and invoices" },
  { href: "/admin/settings/notifications", label: "Notifications", icon: "notifications", permission: "settings.write", hint: "Emails and WhatsApp" },
  { href: "/admin/settings/seo", label: "Search and tracking", icon: "seo", permission: "settings.write", hint: "Google title, statistics tools" },
  { href: "/admin/settings/integrations", label: "Integrations", icon: "integrations", permission: "settings.write", hint: "Connected services" },
  { href: "/admin/settings/staff", label: "Staff", icon: "staff", permission: "staff.manage", hint: "People and what they can do" },
  { href: "/admin/settings/security", label: "Security", icon: "security", permission: "settings.write", hint: "Two-step sign-in" },
  { href: "/admin/settings/activity", label: "Activity log", icon: "activity", permission: "audit.view", hint: "Who changed what" },
];
