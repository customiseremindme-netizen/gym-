import type { StatusTone } from "@/lib/orders/view";
import { cn } from "@/lib/utils";

const TONES: Record<StatusTone, string> = {
  good: "bg-good-wash text-good",
  info: "bg-info-wash text-info",
  wait: "bg-warn-wash text-warn",
  bad: "bg-danger-wash text-danger",
  plain: "bg-wash text-body",
};

export function StatusChip({ status, className }: { status: { label: string; tone: StatusTone }; className?: string }) {
  return <span className={cn("chip narrow inline-block px-2.5 py-1 text-[0.95rem] font-semibold", TONES[status.tone], className)}>{status.label}</span>;
}
