export const MONTH_LABELS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const WEEKDAY_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export type DateParts = {
  year: number;
  monthIndex: number;
  day: number;
};

export type CalendarDay = {
  date: string;
  day: number;
  weekday: string;
  isWeekend: boolean;
};

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

export function toIsoDate(year: number, monthIndex: number, day: number) {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export function daysInMonth(year: number, monthIndex: number) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function parseIsoDate(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month - 1)) return null;

  return { year, monthIndex: month - 1, day };
}

export function getCalendarDays(year: number, monthIndex: number): CalendarDay[] {
  const totalDays = daysInMonth(year, monthIndex);

  return Array.from({ length: totalDays }, (_, index) => {
    const day = index + 1;
    const date = new Date(Date.UTC(year, monthIndex, day));
    const weekdayIndex = date.getUTCDay();

    return {
      date: toIsoDate(year, monthIndex, day),
      day,
      weekday: WEEKDAY_LABELS[weekdayIndex],
      isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
    };
  });
}

export function clampDateToMonth(
  isoDate: string,
  year: number,
  monthIndex: number,
) {
  const current = parseIsoDate(isoDate);
  const day = Math.min(current?.day ?? 1, daysInMonth(year, monthIndex));
  return toIsoDate(year, monthIndex, day);
}

export function shiftDate(isoDate: string, amount: number) {
  const current = parseIsoDate(isoDate);
  if (!current) return isoDate;

  const shifted = new Date(
    Date.UTC(current.year, current.monthIndex, current.day + amount),
  );

  return toIsoDate(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
}

export function formatLongDate(isoDate: string) {
  const parts = parseIsoDate(isoDate);
  if (!parts) return isoDate;

  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(parts.year, parts.monthIndex, parts.day)));
}

export function getTodayIso(timeZone = "Asia/Kolkata") {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const values = formatter.formatToParts(new Date());
  const year = values.find((part) => part.type === "year")?.value;
  const month = values.find((part) => part.type === "month")?.value;
  const day = values.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    return "2026-12-13";
  }

  return `${year}-${month}-${day}`;
}
