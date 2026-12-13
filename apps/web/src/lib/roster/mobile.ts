import {
  MONTH_LABELS,
  WEEKDAY_LABELS,
  parseIsoDate,
  shiftDate,
  toIsoDate,
  type CalendarDay,
} from "@/lib/roster/calendar";
import { getEntriesForDate } from "@/lib/roster/adapter";
import type {
  MonthlyRosterView,
  RosterEntryView,
  RosterStaff,
} from "@/lib/roster/adapter";
import type { DraftAction } from "@/lib/roster/draft";

/** A month-grid cell, including days that spill in from the adjacent months. */
export type MonthCalendarCell = CalendarDay & {
  inMonth: boolean;
};

export type DayLocationCount = {
  location: string;
  count: number;
};

export type DaySummary = {
  total: number;
  locations: DayLocationCount[];
};

/** One entry in the mobile day agenda, including staged draft state. */
export type MobileDayEntry = RosterEntryView & {
  key: string;
  displayDuty: string;
  isStaged: boolean;
  isPendingDelete: boolean;
  isPendingCreate: boolean;
  draftId?: string;
};

export type MobileDayGroup = {
  date: string;
  location: string;
  entries: MobileDayEntry[];
};

type MobileDayOptions = {
  staffId?: string;
  fallbackStaff?: {
    staffId: string;
    name: string;
    designation?: string;
  };
};

function calendarDayFor(date: string): CalendarDay {
  const parts = parseIsoDate(date);
  if (!parts) {
    throw new Error("Invalid ISO date: " + date);
  }

  const weekdayIndex = new Date(
    Date.UTC(parts.year, parts.monthIndex, parts.day),
  ).getUTCDay();

  return {
    date,
    day: parts.day,
    weekday: WEEKDAY_LABELS[weekdayIndex],
    isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
  };
}

/**
 * Return the Sunday-to-Saturday week that contains the supplied date.
 * The week may cross a month boundary.
 */
export function getWeekDays(date: string): CalendarDay[] {
  const parts = parseIsoDate(date);
  if (!parts) return [];

  const weekdayIndex = new Date(
    Date.UTC(parts.year, parts.monthIndex, parts.day),
  ).getUTCDay();
  const start = shiftDate(date, -weekdayIndex);

  return Array.from({ length: 7 }, (_, index) =>
    calendarDayFor(shiftDate(start, index)),
  );
}

/**
 * Return six stable calendar rows for the month, Sunday-first.
 * Adjacent-month cells are included so the grid height does not jump.
 */
export function getMonthCalendarCells(
  year: number,
  monthIndex: number,
): MonthCalendarCell[] {
  const firstOfMonth = toIsoDate(year, monthIndex, 1);
  const firstWeekday = new Date(
    Date.UTC(year, monthIndex, 1),
  ).getUTCDay();
  const start = shiftDate(firstOfMonth, -firstWeekday);

  return Array.from({ length: 42 }, (_, index) => {
    const date = shiftDate(start, index);
    const parts = parseIsoDate(date);
    return {
      ...calendarDayFor(date),
      inMonth:
        parts?.year === year && parts.monthIndex === monthIndex,
    };
  });
}

/** Count the recorded entries on one date, optionally for one staff member. */
export function getDayEntryCount(
  view: MonthlyRosterView,
  date: string,
  staffId?: string,
): number {
  let count = 0;
  for (const day of view.days) {
    if (day.date !== date) continue;
    for (const entry of day.entries) {
      if (staffId && entry.staffId !== staffId) continue;
      count += 1;
    }
  }
  return count;
}

/**
 * Summarise a date by location. This counts recorded entries, not staff or
 * staffing requirements, because those rules are not confirmed.
 */
export function getDaySummary(
  view: MonthlyRosterView,
  date: string,
  staffId?: string,
): DaySummary {
  const counts = new Map<string, number>();

  for (const day of view.days) {
    if (day.date !== date) continue;
    for (const entry of day.entries) {
      if (staffId && entry.staffId !== staffId) continue;
      counts.set(day.location, (counts.get(day.location) ?? 0) + 1);
    }
  }

  const locations = Array.from(counts.entries())
    .filter(([, count]) => count > 0)
    .map(([location, count]) => ({ location, count }));

  return {
    total: locations.reduce((total, item) => total + item.count, 0),
    locations,
  };
}

/** Return one staff member's entries for the month in date order. */
export function getStaffMonthSchedule(
  view: MonthlyRosterView,
  staffId: string,
): RosterEntryView[] {
  const entries: RosterEntryView[] = [];

  for (const day of view.days) {
    for (const entry of day.entries) {
      if (entry.staffId === staffId) entries.push(entry);
    }
  }

  return entries.sort((left, right) => {
    const dateCompare = left.date.localeCompare(right.date);
    if (dateCompare !== 0) return dateCompare;
    return left.location.localeCompare(right.location);
  });
}

/** Filter the known staff list by name or designation. */
export function filterStaffList(
  staff: RosterStaff[],
  query: string,
): RosterStaff[] {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return staff;

  return staff.filter((member) => {
    return (
      member.name.toLocaleLowerCase().includes(term) ||
      member.designation.toLocaleLowerCase().includes(term)
    );
  });
}

function staffName(staff: RosterStaff[], staffId: string): string {
  return staff.find((member) => member.staffId === staffId)?.name ?? staffId;
}

/** Compact date label for mobile list rows, for example "3 Dec". */
export function formatShortDate(date: string): string {
  const parts = parseIsoDate(date);
  if (!parts) return date;
  return `${parts.day} ${MONTH_LABELS[parts.monthIndex].slice(0, 3)}`;
}

/** Human-readable draft label for the mobile review sheet. */
export function describeDraftAction(
  action: DraftAction,
  staff: RosterStaff[],
  entries: RosterEntryView[],
): string {
  if (action.type === "create") {
    return (
      "Add " +
      action.duty +
      " for " +
      staffName(staff, action.staffId) +
      " on " +
      formatShortDate(action.date) +
      " at " +
      action.location
    );
  }

  const entry = entries.find((item) => item.entryId === action.entryId);

  if (action.type === "update") {
    return entry
      ? "Change " +
          entry.name +
          "'s " +
          entry.duty +
          " on " +
          formatShortDate(entry.date) +
          " at " +
          entry.location +
          " to " +
          action.duty
      : "Change entry " + action.entryId + " to " + action.duty;
  }

  return entry
    ? "Remove " +
        entry.duty +
        " for " +
        entry.name +
        " on " +
        formatShortDate(entry.date) +
        " at " +
        entry.location
    : "Remove entry " + action.entryId;
}

function sortEntries(left: MobileDayEntry, right: MobileDayEntry): number {
  const deleteCompare =
    Number(left.isPendingDelete) - Number(right.isPendingDelete);
  if (deleteCompare !== 0) return deleteCompare;

  const nameCompare = left.name.localeCompare(right.name);
  if (nameCompare !== 0) return nameCompare;

  return left.location.localeCompare(right.location);
}

/**
 * Build the mobile day agenda from live entries and pending draft creates.
 * Existing entries keep their IDs; pending creates use their draft ID.
 */
export function getMobileDayGroups(
  view: MonthlyRosterView,
  date: string,
  draftActions: DraftAction[],
  options: MobileDayOptions = {},
): MobileDayGroup[] {
  const groups: MobileDayGroup[] = getEntriesForDate(view, date)
    .map((day) => ({
      date: day.date,
      location: day.location,
      entries: day.entries
        .filter(
          (entry) => !options.staffId || entry.staffId === options.staffId,
        )
        .map((entry): MobileDayEntry => {
          const update = draftActions.find(
            (action): action is Extract<DraftAction, { type: "update" }> =>
              action.type === "update" && action.entryId === entry.entryId,
          );
          const isPendingDelete = draftActions.some(
            (action) =>
              action.type === "delete" && action.entryId === entry.entryId,
          );

          return {
            ...entry,
            key: entry.entryId,
            displayDuty: update?.duty ?? entry.duty,
            isStaged: Boolean(update || isPendingDelete),
            isPendingDelete,
            isPendingCreate: false,
          };
        })
        .sort(sortEntries),
    }))
    .filter((group) => group.entries.length > 0);

  for (const action of draftActions) {
    if (action.type !== "create" || action.date !== date) continue;
    if (options.staffId && action.staffId !== options.staffId) continue;

    const member = view.staff.find(
      (staff) => staff.staffId === action.staffId,
    );
    const fallback =
      options.fallbackStaff?.staffId === action.staffId
        ? options.fallbackStaff
        : undefined;

    const entry: MobileDayEntry = {
      entryId: action.id,
      draftId: action.id,
      staffId: action.staffId,
      name: member?.name ?? fallback?.name ?? action.staffId,
      designation:
        member?.designation ?? fallback?.designation ?? "",
      duty: action.duty,
      displayDuty: action.duty,
      source: "draft",
      location: action.location,
      date: action.date,
      key: action.id,
      isStaged: true,
      isPendingDelete: false,
      isPendingCreate: true,
    };

    let group = groups.find((item) => item.location === action.location);
    if (!group) {
      group = { date, location: action.location, entries: [] };
      groups.push(group);
    }
    group.entries.push(entry);
  }

  for (const group of groups) {
    group.entries.sort(sortEntries);
  }

  return groups;
}
