import { describe, expect, it } from "vitest";
import {
  adaptMonthlyRoster,
  getEntriesByStaffAndDate,
  getEntriesForDate,
  getStaffForDate,
  type MonthlyRosterView,
} from "@/lib/roster/adapter";
import type { MonthlyRoster, RosterEntry, RosterLocation } from "@/lib/api/types";

function entry(overrides: Partial<RosterEntry> = {}): RosterEntry {
  return {
    id: "entry-1",
    staff_id: "aarti-thakur",
    name: "Aarti Thakur",
    designation: "Meteorologist-A",
    group: "Meteorologist",
    duty: "M",
    source: "roster",
    ...overrides,
  };
}

function day(
  date: string,
  location: RosterLocation,
  entries: RosterEntry[],
): MonthlyRoster["days"][number] {
  return { date, location, entries };
}

function roster(overrides: Partial<MonthlyRoster> = {}): MonthlyRoster {
  return {
    month: "2026-10",
    days: [day("2026-10-29", "MWO", [entry()])],
    ...overrides,
  };
}

describe("adaptMonthlyRoster", () => {
  it("preserves entry ids, staff ids, dates, locations, duties and sources", () => {
    const view = adaptMonthlyRoster(
      roster({
        days: [
          day("2026-10-29", "Juhu", [
            entry({
              id: "entry-9",
              staff_id: "rahul-yadav",
              name: "Rahul Yadav",
              designation: "Scientific Assistant",
              group: "Support",
              duty: "EJ",
              source: "cover",
            }),
          ]),
        ],
      }),
    );

    expect(view.month).toBe("2026-10");
    expect(view.days).toHaveLength(1);
    const dayView = view.days[0];
    expect(dayView.date).toBe("2026-10-29");
    expect(dayView.location).toBe("Juhu");
    expect(dayView.entries).toHaveLength(1);
    expect(dayView.entries[0]).toMatchObject({
      entryId: "entry-9",
      staffId: "rahul-yadav",
      name: "Rahul Yadav",
      designation: "Scientific Assistant",
      duty: "EJ",
      source: "cover",
      location: "Juhu",
      date: "2026-10-29",
    });
  });

  it("does not expose batch or group information as presentation data", () => {
    const view = adaptMonthlyRoster(roster());
    const entryView = view.days[0].entries[0];
    expect((entryView as unknown as { group?: string }).group).toBeUndefined();
    expect(view.staff[0]).not.toHaveProperty("batchId");
  });

  it("returns an empty roster when the API returns no days", () => {
    const view = adaptMonthlyRoster(roster({ days: [] }));
    expect(view.month).toBe("2026-10");
    expect(view.days).toEqual([]);
    expect(view.staff).toEqual([]);
  });

  it("keeps multiple locations on one date as separate day groups", () => {
    const view = adaptMonthlyRoster(
      roster({
        days: [
          day("2026-10-29", "MWO", [entry()]),
          day("2026-10-29", "Juhu", [
            entry({
              id: "entry-2",
              staff_id: "rahul-yadav",
              name: "Rahul Yadav",
            }),
          ]),
        ],
      }),
    );

    expect(view.days).toHaveLength(2);
    const locations = view.days.map((d) => d.location).sort();
    expect(locations).toEqual(["Juhu", "MWO"]);
  });

  it("keeps multiple entries for one staff member on one date", () => {
    const view = adaptMonthlyRoster(
      roster({
        days: [
          day("2026-10-29", "MWO", [
            entry({ id: "entry-1", duty: "M" }),
            entry({ id: "entry-2", duty: "E" }),
          ]),
        ],
      }),
    );

    const dayView = view.days[0];
    expect(dayView.entries).toHaveLength(2);
    expect(dayView.entries.map((e) => e.duty)).toEqual(["M", "E"]);
    expect(dayView.entries.map((e) => e.entryId)).toEqual(["entry-1", "entry-2"]);
  });

  it("builds a unique staff list from all entries", () => {
    const view = adaptMonthlyRoster(
      roster({
        days: [
          day("2026-10-29", "MWO", [
            entry({ staff_id: "aarti-thakur", name: "Aarti Thakur" }),
            entry({
              staff_id: "rahul-yadav",
              name: "Rahul Yadav",
              designation: "Scientific Assistant",
            }),
          ]),
        ],
      }),
    );

    expect(view.staff).toEqual([
      { staffId: "aarti-thakur", name: "Aarti Thakur", designation: "Meteorologist-A" },
      { staffId: "rahul-yadav", name: "Rahul Yadav", designation: "Scientific Assistant" },
    ]);
  });
});

describe("getEntriesForDate", () => {
  it("returns entries grouped by location for a date", () => {
    const view: MonthlyRosterView = adaptMonthlyRoster(
      roster({
        days: [
          day("2026-10-29", "MWO", [entry()]),
          day("2026-10-30", "MWO", [entry()]),
        ],
      }),
    );

    const result = getEntriesForDate(view, "2026-10-29");
    expect(result).toHaveLength(1);
    expect(result[0].location).toBe("MWO");
    expect(result[0].entries).toHaveLength(1);
  });

  it("returns an empty array for a date with no entries", () => {
    const view = adaptMonthlyRoster(roster());
    expect(getEntriesForDate(view, "2026-10-30")).toEqual([]);
  });
});

describe("getEntriesByStaffAndDate", () => {
  it("returns all entries for one staff member on one date", () => {
    const view = adaptMonthlyRoster(
      roster({
        days: [
          day("2026-10-29", "MWO", [
            entry({ id: "entry-1", staff_id: "aarti-thakur", duty: "M" }),
            entry({ id: "entry-2", staff_id: "aarti-thakur", duty: "E" }),
          ]),
        ],
      }),
    );

    const result = getEntriesByStaffAndDate(view, "aarti-thakur", "2026-10-29");
    expect(result).toHaveLength(2);
    expect(result.map((e) => e.entryId)).toEqual(["entry-1", "entry-2"]);
  });

  it("returns an empty array when the staff member has no entry on that date", () => {
    const view = adaptMonthlyRoster(roster());
    expect(getEntriesByStaffAndDate(view, "nobody", "2026-10-29")).toEqual([]);
  });
});

describe("getStaffForDate", () => {
  it("returns unique staff members for a date", () => {
    const view = adaptMonthlyRoster(
      roster({
        days: [
          day("2026-10-29", "MWO", [
            entry({ staff_id: "aarti-thakur", name: "Aarti Thakur" }),
            entry({ staff_id: "aarti-thakur", name: "Aarti Thakur", id: "entry-2" }),
          ]),
        ],
      }),
    );

    const result = getStaffForDate(view, "2026-10-29");
    expect(result).toHaveLength(1);
    expect(result[0].staffId).toBe("aarti-thakur");
  });
});
