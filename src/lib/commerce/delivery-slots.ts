/** Delivery day and time slots. Pure functions (used by checkout on both sides). */

export type DeliverySettings = {
  slots: string[];
  lead_days: number;
  days_ahead: number;
  cutoff_hour: number;
  closed_weekdays: number[];
};

const DAY = 86_400_000;

/** The days a customer can pick, as YYYY-MM-DD (India time). */
export function deliveryDays(settings: DeliverySettings, now: Date): string[] {
  const india = new Date(now.getTime() + 330 * 60_000);
  const today = Date.UTC(india.getUTCFullYear(), india.getUTCMonth(), india.getUTCDate());
  let first = today + settings.lead_days * DAY;
  if (india.getUTCHours() >= settings.cutoff_hour) first += DAY;
  const days: string[] = [];
  for (let i = 0; i < 40 && days.length < settings.days_ahead; i++) {
    const day = new Date(first + i * DAY);
    if (settings.closed_weekdays.includes(day.getUTCDay())) continue;
    days.push(day.toISOString().slice(0, 10));
  }
  return days;
}

/** Is this day and slot one we offer right now? */
export function isOfferedSlot(settings: DeliverySettings, now: Date, day: string, slot: string): boolean {
  return deliveryDays(settings, now).includes(day) && settings.slots.includes(slot);
}

const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" });
const dayMonth = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** "Fri, 2 Jan" */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${weekday.format(d)}, ${dayMonth.format(d)}`;
}
