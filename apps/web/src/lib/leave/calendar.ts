/**
 * Date helpers for the leave calendar. These build on the roster calendar
 * helpers so both screens share one ISO-date implementation.
 */

import {
  MONTH_LABELS,
  WEEKDAY_LABELS,
  parseIsoDate,
  shiftDate,
  toIsoDate,
} from "@/lib/roster/calendar";
import type { LeaveRequest } from "./types";

export type LeaveCalendarCell = {
  date: string;
  day: number;
  weekday: string;
  isWeekend: boolean;
  /** False for the leading/trailing days that belong to the previous/next month. */
  inMonth: boolean;
};

export function monthKeyFromDate(isoDate: string): string {
  const parts = parseIsoDate(isoDate);
  if (!parts) return isoDate.slice(0, 7);
  return toIsoDate(parts.year, parts.monthIndex, 1).slice(0, 7);
}

export function currentMonthKey(timeZone = "Asia/Kolkata"): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  });
  const values = formatter.formatToParts(new Date());
  const year = values.find((part) => part.type === "year")?.value;
  const month = values.find((part) => part.type === "month")?.value;
  if (!year || !month) return new Date().toISOString().slice(0, 7);
  return `${year}-${month}`;
}

export function shiftMonthKey(monthKey: string, amount: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const shifted = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1 + amount, 1),
  );
  return toIsoDate(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    1,
  ).slice(0, 7);
}

export function monthLabelFromKey(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const monthIndex = Number(match[2]) - 1;
  return `${MONTH_LABELS[monthIndex] ?? match[2]} ${match[1]}`;
}

export function monthPartsFromKey(
  monthKey: string,
): { year: number; monthIndex: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return null;
  return { year: Number(match[1]), monthIndex: Number(match[2]) - 1 };
}

/**
 * Builds a Sunday-first grid of six weeks. Leading and trailing cells belong to
 * the adjacent months and are flagged so the view can mute them.
 */
export function getLeaveMonthGrid(
  year: number,
  monthIndex: number,
): LeaveCalendarCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const leadingDays = firstOfMonth.getUTCDay();
  const start = new Date(
    Date.UTC(year, monthIndex, 1 - leadingDays),
  );

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getTime() + index * 86_400_000);
    const cellYear = date.getUTCFullYear();
    const cellMonth = date.getUTCMonth();
    const cellDay = date.getUTCDate();
    const weekdayIndex = date.getUTCDay();

    return {
      date: toIsoDate(cellYear, cellMonth, cellDay),
      day: cellDay,
      weekday: WEEKDAY_LABELS[weekdayIndex]!,
      isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
      inMonth: cellYear === year && cellMonth === monthIndex,
    };
  });
}

/** Returns the Sunday-first week that contains `isoDate`. */
export function getLeaveWeekDays(isoDate: string): LeaveCalendarCell[] {
  const parts = parseIsoDate(isoDate);
  if (!parts) return [];

  const weekdayIndex = new Date(
    Date.UTC(parts.year, parts.monthIndex, parts.day),
  ).getUTCDay();
  const start = shiftDate(isoDate, -weekdayIndex);

  return Array.from({ length: 7 }, (_, index) =>
    toCalendarCell(shiftDate(start, index)),
  );
}

export function toCalendarCell(isoDate: string): LeaveCalendarCell {
  const parts = parseIsoDate(isoDate);
  if (!parts) {
    return {
      date: isoDate,
      day: 1,
      weekday: "",
      isWeekend: false,
      inMonth: true,
    };
  }
  const date = new Date(Date.UTC(parts.year, parts.monthIndex, parts.day));
  const weekdayIndex = date.getUTCDay();
  return {
    date: isoDate,
    day: parts.day,
    weekday: WEEKDAY_LABELS[weekdayIndex]!,
    isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
    inMonth: true,
  };
}

/**
 * Returns the dates covered by a leave request. The current contract stores one
 * date per request, so this is the single date. Multi-day expansion arrives
 * with the Track A `end_date` change and this helper then expands the range.
 */
export function getLeaveDates(
  leave: Pick<LeaveRequest, "date"> & { end_date?: string | null },
): string[] {
  return [leave.date];
}

/** Unique month keys needed to display the supplied dates. */
export function getMonthsForDates(isoDates: string[]): string[] {
  const unique = new Set(isoDates.map(monthKeyFromDate));
  return [...unique].sort();
}

/** Groups leave requests by date and sorts each group by staff name. */
export function groupLeavesByDate(
  leaves: LeaveRequest[],
): Map<string, LeaveRequest[]> {
  const grouped = new Map<string, LeaveRequest[]>();
  for (const leave of leaves) {
    for (const date of getLeaveDates(leave)) {
      const bucket = grouped.get(date);
      if (bucket) {
        bucket.push(leave);
      } else {
        grouped.set(date, [leave]);
      }
    }
  }
  for (const bucket of grouped.values()) {
    bucket.sort((a, b) => a.staff_name.localeCompare(b.staff_name));
  }
  return grouped;
}
