import { describe, expect, it } from "vitest";
import {
  currentMonthKey,
  getLeaveDates,
  getLeaveMonthGrid,
  getLeaveWeekDays,
  getMonthsForDates,
  groupLeavesByDate,
  monthKeyFromDate,
  monthLabelFromKey,
  shiftMonthKey,
} from "./calendar";
import type { LeaveRequest } from "./types";

function leave(overrides: Partial<LeaveRequest>): LeaveRequest {
  return {
    id: "leave-1",
    staff_id: "staff-1",
    staff_name: "Aarti Thakur",
    date: "2026-12-14",
    end_date: null,
    type: "Casual Leave",
    status: "approved",
    vacated_duty: null,
    vacated_entry_id: null,
    approved_by: null,
    decided_at: null,
    decided_by: null,
    decision_reason: null,
    applied_at: "2026-12-01T00:00:00.000Z",
    applied_by: "user-1",
    remarks: null,
    source: null,
    decisions: [],
    ...overrides,
  };
}

describe("leave month grid", () => {
  it("starts on Sunday and returns six weeks", () => {
    const cells = getLeaveMonthGrid(2026, 11); // December 2026

    expect(cells).toHaveLength(42);
    expect(cells[0]!.date).toBe("2026-11-29");
    expect(cells[0]!.weekday).toBe("Sun");
    expect(cells[2]!.date).toBe("2026-12-01");
    expect(cells[2]!.inMonth).toBe(true);
    expect(cells[0]!.inMonth).toBe(false);
    expect(cells[41]!.date).toBe("2027-01-09");
  });

  it("flags weekend cells", () => {
    const cells = getLeaveMonthGrid(2026, 11);
    const sunday = cells.find((cell) => cell.date === "2026-12-06");
    const monday = cells.find((cell) => cell.date === "2026-12-07");

    expect(sunday?.isWeekend).toBe(true);
    expect(monday?.isWeekend).toBe(false);
  });
});

describe("leave week days", () => {
  it("returns the Sunday-first week around the anchor date", () => {
    const days = getLeaveWeekDays("2026-12-13");

    expect(days).toHaveLength(7);
    expect(days[0]!.date).toBe("2026-12-13");
    expect(days[0]!.weekday).toBe("Sun");
    expect(days[6]!.date).toBe("2026-12-19");
  });

  it("clamps to the containing week for mid-week dates", () => {
    const days = getLeaveWeekDays("2026-12-16");

    expect(days[0]!.date).toBe("2026-12-13");
    expect(days[3]!.date).toBe("2026-12-16");
  });
});

describe("month helpers", () => {
  it("shifts across year boundaries", () => {
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
  });

  it("formats a month key", () => {
    expect(monthLabelFromKey("2026-12")).toBe("December 2026");
  });

  it("derives a month key from an ISO date", () => {
    expect(monthKeyFromDate("2026-12-13")).toBe("2026-12");
  });

  it("returns a current month key in YYYY-MM form", () => {
    expect(currentMonthKey()).toMatch(/^\d{4}-\d{2}$/);
  });

  it("returns unique months in order", () => {
    expect(
      getMonthsForDates(["2026-12-31", "2027-01-01", "2026-12-01"]),
    ).toEqual(["2026-12", "2027-01"]);
  });
});

describe("leave grouping", () => {
  it("keeps one date per request until ranges are supported", () => {
    expect(getLeaveDates(leave({ date: "2026-12-14" }))).toEqual([
      "2026-12-14",
    ]);
  });

  it("groups requests by date and sorts by staff name", () => {
    const grouped = groupLeavesByDate([
      leave({ id: "2", staff_name: "Zara Khan", date: "2026-12-14" }),
      leave({ id: "1", staff_name: "Aarti Thakur", date: "2026-12-14" }),
      leave({ id: "3", staff_name: "Meera Rao", date: "2026-12-15" }),
    ]);

    expect(grouped.get("2026-12-14")?.map((item) => item.staff_name)).toEqual([
      "Aarti Thakur",
      "Zara Khan",
    ]);
    expect(grouped.get("2026-12-15")).toHaveLength(1);
  });
});
