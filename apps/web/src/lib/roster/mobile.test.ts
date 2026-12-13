import { describe, expect, it } from "vitest";
import type { DraftAction } from "./draft";
import type {
  MonthlyRosterView,
  RosterEntryView,
  RosterStaff,
} from "./adapter";
import {
  describeDraftAction,
  filterStaffList,
  formatShortDate,
  getDayEntryCount,
  getDaySummary,
  getMobileDayGroups,
  getMonthCalendarCells,
  getStaffMonthSchedule,
  getWeekDays,
} from "./mobile";

const aarti: RosterStaff = {
  staffId: "aarti",
  name: "Aarti Thakur",
  designation: "Meteorologist-A",
};

const amit: RosterStaff = {
  staffId: "amit",
  name: "Amit Kumar",
  designation: "Meteorologist-B",
};

const sunil: RosterStaff = {
  staffId: "sunil",
  name: "Sunil Patel",
  designation: "Scientific Assistant",
};

const entryA: RosterEntryView = {
  entryId: "entry-a",
  staffId: "aarti",
  name: "Aarti Thakur",
  designation: "Meteorologist-A",
  duty: "M",
  source: "roster",
  location: "MWO",
  date: "2026-12-01",
};

const entryB: RosterEntryView = {
  entryId: "entry-b",
  staffId: "amit",
  name: "Amit Kumar",
  designation: "Meteorologist-B",
  duty: "E",
  source: "leave",
  location: "MWO",
  date: "2026-12-01",
};

const entryC: RosterEntryView = {
  entryId: "entry-c",
  staffId: "sunil",
  name: "Sunil Patel",
  designation: "Scientific Assistant",
  duty: "EJ",
  source: "cover",
  location: "Juhu",
  date: "2026-12-01",
};

const entryD: RosterEntryView = {
  entryId: "entry-d",
  staffId: "aarti",
  name: "Aarti Thakur",
  designation: "Meteorologist-A",
  duty: "N",
  source: "roster",
  location: "MWO",
  date: "2026-12-02",
};

const view: MonthlyRosterView = {
  month: "2026-12",
  days: [
    { date: "2026-12-01", location: "MWO", entries: [entryA, entryB] },
    { date: "2026-12-01", location: "Juhu", entries: [entryC] },
    { date: "2026-12-02", location: "MWO", entries: [entryD] },
  ],
  staff: [aarti, amit, sunil],
};

describe("mobile roster helpers", () => {
  it("builds a Sunday-first week across a month boundary", () => {
    const week = getWeekDays("2026-12-01");

    expect(week).toHaveLength(7);
    expect(week[0]).toMatchObject({
      date: "2026-11-29",
      weekday: "Sun",
    });
    expect(week[6]).toMatchObject({
      date: "2026-12-05",
      weekday: "Sat",
    });
  });

  it("builds six stable month rows with adjacent-month cells", () => {
    const cells = getMonthCalendarCells(2026, 11);

    expect(cells).toHaveLength(42);
    expect(cells[0]).toMatchObject({
      date: "2026-11-29",
      inMonth: false,
    });
    expect(cells[cells.length - 1]).toMatchObject({
      date: "2027-01-09",
      inMonth: false,
    });
    expect(cells.filter((cell) => cell.inMonth)).toHaveLength(31);
  });

  it("counts entries on a date, optionally for one staff member", () => {
    expect(getDayEntryCount(view, "2026-12-01")).toBe(3);
    expect(getDayEntryCount(view, "2026-12-01", "aarti")).toBe(1);
    expect(getDayEntryCount(view, "2026-12-03")).toBe(0);
  });

  it("summarises entries by location without inventing staffing rules", () => {
    expect(getDaySummary(view, "2026-12-01")).toEqual({
      total: 3,
      locations: [
        { location: "MWO", count: 2 },
        { location: "Juhu", count: 1 },
      ],
    });

    expect(getDaySummary(view, "2026-12-01", "aarti")).toEqual({
      total: 1,
      locations: [{ location: "MWO", count: 1 }],
    });
  });

  it("returns one staff member's month schedule in date order", () => {
    expect(
      getStaffMonthSchedule(view, "aarti").map((entry) => entry.entryId),
    ).toEqual(["entry-a", "entry-d"]);
  });

  it("filters staff by name or designation", () => {
    expect(filterStaffList(view.staff, "amit")).toEqual([amit]);
    expect(filterStaffList(view.staff, "scientific")).toEqual([sunil]);
    expect(filterStaffList(view.staff, "  ")).toEqual(view.staff);
  });

  it("merges pending creates and staged state into the day agenda", () => {
    const actions: DraftAction[] = [
      { type: "update", entryId: "entry-a", duty: "E" },
      { type: "delete", entryId: "entry-b" },
      {
        type: "create",
        id: "draft-new",
        staffId: "new-staff",
        date: "2026-12-01",
        location: "Juhu",
        duty: "N",
      },
    ];

    const groups = getMobileDayGroups(view, "2026-12-01", actions, {
      fallbackStaff: {
        staffId: "new-staff",
        name: "New Staff",
        designation: "MTS",
      },
    });

    const mwo = groups.find((group) => group.location === "MWO");
    const juhu = groups.find((group) => group.location === "Juhu");

    expect(mwo?.entries.find((entry) => entry.entryId === "entry-a")).toMatchObject({
      displayDuty: "E",
      isStaged: true,
    });
    expect(mwo?.entries.find((entry) => entry.entryId === "entry-b")).toMatchObject({
      isPendingDelete: true,
    });
    expect(juhu?.entries.find((entry) => entry.draftId === "draft-new")).toMatchObject({
      name: "New Staff",
      displayDuty: "N",
      isPendingCreate: true,
    });
  });

  it("filters the day agenda to one staff member", () => {
    const groups = getMobileDayGroups(view, "2026-12-01", [], {
      staffId: "aarti",
    });

    expect(groups).toHaveLength(1);
    expect(groups[0].entries.map((entry) => entry.entryId)).toEqual([
      "entry-a",
    ]);
  });

  it("formats compact date labels for mobile lists", () => {
    expect(formatShortDate("2026-12-03")).toBe("3 Dec");
    expect(formatShortDate("not-a-date")).toBe("not-a-date");
  });

  it("describes draft actions for the review sheet", () => {
    expect(
      describeDraftAction(
        { type: "update", entryId: "entry-a", duty: "N" },
        view.staff,
        [entryA],
      ),
    ).toContain("Change Aarti Thakur's M");
    expect(
      describeDraftAction(
        {
          type: "create",
          id: "draft-new",
          staffId: "aarti",
          date: "2026-12-03",
          location: "MWO",
          duty: "OFF",
        },
        view.staff,
        [],
      ),
    ).toContain("Add OFF for Aarti Thakur");
  });
});
