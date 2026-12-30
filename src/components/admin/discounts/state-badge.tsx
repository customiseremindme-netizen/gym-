import type { DiscountState } from "@/lib/commerce/discount-draft";
import { Badge, type BadgeTone } from "../ui/badge";

const STATES: Record<DiscountState, { label: string; tone: BadgeTone }> = {
  on: { label: "Active", tone: "good" },
  planned: { label: "Planned", tone: "info" },
  ended: { label: "Ended", tone: "plain" },
  full: { label: "Used up", tone: "plain" },
  off: { label: "Off", tone: "plain" },
};

export const DiscountBadge = ({ state }: { state: DiscountState }) => <Badge tone={STATES[state].tone}>{STATES[state].label}</Badge>;
