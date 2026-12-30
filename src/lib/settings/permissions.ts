import type { Permission } from "@/lib/auth/permissions";
import type { SettingsKey } from "./schema";

/** Settings that people other than the owner and admins look after. All others need "settings.write". */
const LOOKED_AFTER_BY: Partial<Record<SettingsKey, Permission>> = {
  shipping: "shipping.write",
  delivery: "shipping.write",
  navigation: "content.write",
  footer: "content.write",
  announcement: "content.write",
  product_page: "content.write",
  newsletter: "marketing.write",
  reviews: "reviews.moderate",
};

export const settingPermission = (key: string): Permission => LOOKED_AFTER_BY[key as SettingsKey] ?? "settings.write";

/** The settings someone with these permissions may change besides the general ones. */
export const settingsFor = (may: (p: Permission) => boolean): string[] => Object.entries(LOOKED_AFTER_BY).flatMap(([key, p]) => (may(p!) ? [key] : []));
