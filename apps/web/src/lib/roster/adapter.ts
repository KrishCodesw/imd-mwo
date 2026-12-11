import type {
  MonthlyRoster,
  RosterEntry,
  RosterLocation,
} from "@/lib/api/types";

/**
 * Presentation types. These are distinct from the API contract types so the
 * boundary between live API data and UI presentation data stays explicit.
 */

/** A staff member observed in API roster data, not a mock batch member. */
export type RosterStaff = {
  staffId: string;
  name: string;
  designation: string;
};

/** A roster entry shaped for presentation. All fields come from the API. */
export type RosterEntryView = {
  entryId: string;
  staffId: string;
  name: string;
  designation: string;
  duty: string;
  source: string;
  location: RosterLocation;
  date: string;
};

/** A day's entries grouped by location. */
export type RosterDayView = {
  date: string;
  location: string;
  entries: RosterEntryView[];
};

/** The adapted monthly roster, ready for the UI. */
export type MonthlyRosterView = {
  month: string;
  days: RosterDayView[];
  staff: RosterStaff[];
};

/** Convert a single API entry into a presentation entry. */
function adaptEntry(
  entry: RosterEntry,
  date: string,
  location: RosterLocation,
): RosterEntryView {
  return {
    entryId: entry.id,
    staffId: entry.staff_id,
    name: entry.name,
    designation: entry.designation,
    duty: entry.duty,
    source: entry.source,
    location,
    date,
  };
}

/**
 * Convert the API monthly roster into a presentation view.
 *
 * - Preserves entry IDs, staff IDs, dates, locations, duties and sources.
 * - Does not infer batch assignments from `group`.
 * - Does not invent shift meanings from duty codes.
 * - Keeps every entry the API returns, including multiple entries for the same
 *   staff member and date.
 */
export function adaptMonthlyRoster(apiRoster: MonthlyRoster): MonthlyRosterView {
  const staffById = new Map<string, RosterStaff>();
  const days: RosterDayView[] = apiRoster.days.map((day) => ({
    date: day.date,
    location: day.location,
    entries: day.entries.map((entry) => {
      const view = adaptEntry(entry, day.date, day.location);
      if (!staffById.has(view.staffId)) {
        staffById.set(view.staffId, {
          staffId: view.staffId,
          name: view.name,
          designation: view.designation,
        });
      }
      return view;
    }),
  }));

  const staff = Array.from(staffById.values()).sort((left, right) =>
    left.name.localeCompare(right.name),
  );

  return {
    month: apiRoster.month,
    days,
    staff,
  };
}

/**
 * Return all entries for a single date, grouped by location.
 * Multiple entries for the same staff member on one date are preserved.
 */
export function getEntriesForDate(
  view: MonthlyRosterView,
  date: string,
): RosterDayView[] {
  return view.days.filter((day) => day.date === date);
}

/**
 * Return all entries for a single staff member on a single date.
 * Supports multiple entries for the same staff member and date.
 */
export function getEntriesByStaffAndDate(
  view: MonthlyRosterView,
  staffId: string,
  date: string,
): RosterEntryView[] {
  const result: RosterEntryView[] = [];
  for (const day of view.days) {
    if (day.date !== date) continue;
    for (const entry of day.entries) {
      if (entry.staffId === staffId) result.push(entry);
    }
  }
  return result;
}

/** Return the unique staff members who have entries on a given date. */
export function getStaffForDate(
  view: MonthlyRosterView,
  date: string,
): RosterStaff[] {
  const seen = new Set<string>();
  const result: RosterStaff[] = [];
  for (const day of view.days) {
    if (day.date !== date) continue;
    for (const entry of day.entries) {
      if (seen.has(entry.staffId)) continue;
      seen.add(entry.staffId);
      const staff = view.staff.find((s) => s.staffId === entry.staffId);
      if (staff) result.push(staff);
    }
  }
  return result.sort((left, right) => left.name.localeCompare(right.name));
}
