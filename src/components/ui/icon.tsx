import {
  Award,
  CalendarDays,
  Clock,
  Droplet,
  FlaskConical,
  Gift,
  Heart,
  Leaf,
  MapPin,
  Package,
  Phone,
  Recycle,
  RotateCcw,
  SearchCheck,
  ShieldCheck,
  Sprout,
  Sun,
  Truck,
  Wallet,
  Wheat,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";
import type { IconName } from "@/lib/cms/sections";

export const ICONS: Record<IconName, LucideIcon> = {
  leaf: Leaf,
  sprout: Sprout,
  sun: Sun,
  droplet: Droplet,
  wheat: Wheat,
  flask: FlaskConical,
  "search-check": SearchCheck,
  "shield-check": ShieldCheck,
  truck: Truck,
  clock: Clock,
  package: Package,
  recycle: Recycle,
  rotate: RotateCcw,
  heart: Heart,
  "map-pin": MapPin,
  calendar: CalendarDays,
  wallet: Wallet,
  phone: Phone,
  gift: Gift,
  award: Award,
};

/** An icon the owner picked by name. */
export function Icon({ name, ...props }: LucideProps & { name: string }) {
  const Shape = ICONS[name as IconName] ?? Leaf;
  return <Shape aria-hidden strokeWidth={1.8} {...props} />;
}
