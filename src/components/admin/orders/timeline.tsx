import { Eye, Mail, MessageSquareText, StickyNote } from "lucide-react";
import { whenText } from "@/lib/admin/format";
import type { TimelineEntry } from "@/lib/admin/orders";
import { cn } from "@/lib/utils";

const DAY = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
const TIME = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** "Today", "Yesterday" or the full day. */
const dayName = (iso: string) => {
  const text = whenText(iso);
  return text.startsWith("Today") ? "Today" : text.startsWith("Yesterday") ? "Yesterday" : DAY.format(new Date(iso));
};

/** What happened with an order, newest first, grouped by day. */
export function Timeline({ entries }: { entries: TimelineEntry[] }) {
  const days: { day: string; entries: TimelineEntry[] }[] = [];
  for (const e of entries) {
    const day = dayName(e.at);
    const last = days.at(-1);
    if (last?.day === day) last.entries.push(e);
    else days.push({ day, entries: [e] });
  }
  return (
    <div className="grid gap-4">
      {days.map((d) => (
        <section key={d.day}>
          <h3 className="mb-2 text-xs font-medium text-ad-sub">{d.day}</h3>
          <ol className="grid">
            {d.entries.map((e, i) => {
              const Icon = e.kind === "note" ? StickyNote : e.kind === "update" ? MessageSquareText : e.kind === "mail" ? Mail : null;
              return (
                <li key={e.key} className="relative grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-2.5 pb-3.5 last:pb-0">
                  {i < d.entries.length - 1 ? <span aria-hidden className="absolute bottom-0 left-[calc(0.625rem-0.5px)] top-5 w-px bg-ad-line" /> : null}
                  <span className="grid h-5 place-items-center">
                    {Icon ? <Icon aria-hidden className="size-4 text-ad-sub" /> : <span aria-hidden className="size-2 rounded-full bg-[#8a8a8a] ring-2 ring-white" />}
                  </span>
                  <div className={cn("min-w-0", (e.kind === "note" || e.kind === "update") && "rounded-lg bg-ad-fill px-3 py-2")}>
                    <p className="whitespace-pre-line break-words">{e.text}</p>
                    {e.problem ? <p className="break-words text-ad-bad-ink">{e.problem}</p> : null}
                    {e.who || e.kind === "update" ? (
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ad-sub">
                        {e.who}
                        {e.kind === "update" ? (
                          <span className="inline-flex items-center gap-1">
                            <Eye aria-hidden className="size-3.5" />
                            The customer sees this
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                  <time dateTime={e.at} className="whitespace-nowrap pt-px text-xs text-ad-sub">
                    {TIME.format(new Date(e.at)).toLowerCase()}
                  </time>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
