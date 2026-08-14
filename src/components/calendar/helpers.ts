/**
 * Pure calendar helpers (month grid + item shaping) — unit tested.
 * All dates handled as local-time Date objects / yyyy-mm-dd strings.
 */
import { toISODate, parseISODate } from "@/lib/format";

export interface GridDay {
  date: string; // yyyy-mm-dd
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/** First day of the week grid is always Monday (UK convention). */
export function getMonthGrid(year: number, month: number, today = new Date()): GridDay[] {
  const firstOfMonth = new Date(year, month, 1);
  const offset = (firstOfMonth.getDay() + 6) % 7; // Mon=0 … Sun=6
  const start = new Date(year, month, 1 - offset);

  const todayKey = toISODate(today);

  const days: GridDay[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = toISODate(d);
    days.push({
      date: iso,
      dayOfMonth: d.getDate(),
      inCurrentMonth: d.getMonth() === month,
      isToday: iso === todayKey,
    });
  }
  return days;
}

/** True when a single-day or multi-day item occupies `date`. Reversed ranges span the full interval. */
export function itemSpansDate(date: string, itemDate: string, itemEndDate?: string | null): boolean {
  if (!itemEndDate) return itemDate === date;
  const start = itemDate < itemEndDate ? itemDate : itemEndDate;
  const end = itemDate < itemEndDate ? itemEndDate : itemDate;
  return date >= start && date <= end;
}

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export { toISODate, parseISODate };