import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareSheetRows } from "../src/sheet-compare.js";
import {
  SHEET_WARNING_CODES,
  buildSheetRows,
  type SheetRow,
  type SheetStaff,
} from "../src/sheet.js";

type SampleRow = SheetRow;
type SeedStaff = { name: string; designation: string; group: string };

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;
}

const sample = readJson<SampleRow[]>("../../seed/sample_duty_arrangements.json");
const staffSeed = readJson<SeedStaff[]>("../../seed/staff.json");

const staff: SheetStaff[] = staffSeed.map((member) => ({
  id: member.name,
  name: member.name,
  designation: member.designation,
  group: member.group,
}));

function buildForSheetDate(sheetDate: string) {
  const subset = sample.filter((row) => row.sheet_date === sheetDate);
  const placed = subset.filter((row) => row.kind !== "cancelled");

  return buildSheetRows({
    sheet_date: sheetDate,
    staff,
    roster: placed.map((row) => ({
      staff_id: row.name,
      date: row.date,
      location: row.location,
      duty: row.duty,
      source: row.kind === "cover" ? "cover" : row.kind === "leave" ? "leave" : "roster",
    })),
    leave: subset
      .filter((row) => row.kind === "leave")
      .map((row) => ({
        staff_id: row.name,
        date: row.date,
        leave_type: row.leave_type,
        vacated_duty: row.duty,
      })),
  });
}

describe("compareSheetRows", () => {
  const base: SheetRow = {
    sheet_date: "2026-10-28",
    location: "MWO",
    date: "2026-10-29",
    name: "Aarti Thakur",
    designation: "Meteorologist-A",
    duty: "E",
    leave_type: null,
    remark: "",
    kind: "roster",
  };

  it("matches identical rows", () => {
    const result = compareSheetRows([base], [{ ...base }]);
    expect(result.matches).toBe(true);
    expect(result.hard).toHaveLength(0);
    expect(result.soft).toHaveLength(0);
  });

  it("treats a different duty as a hard difference", () => {
    const result = compareSheetRows([base], [{ ...base, duty: "M" }]);
    expect(result.matches).toBe(false);
    expect(result.hard[0]).toMatchObject({ code: "FIELD_DIFFERS", field: "duty", expected: "E", actual: "M" });
  });

  it("treats a different remark as a soft difference", () => {
    const result = compareSheetRows([base], [{ ...base, remark: "Approved" }]);
    expect(result.matches).toBe(true);
    expect(result.soft[0]).toMatchObject({ severity: "soft", field: "remark" });
  });

  it("reports a missing row as hard", () => {
    const result = compareSheetRows([base], []);
    expect(result.matches).toBe(false);
    expect(result.hard[0]?.code).toBe("ROW_MISSING");
  });

  it("reports an unexpected row as hard", () => {
    const result = compareSheetRows([], [base]);
    expect(result.matches).toBe(false);
    expect(result.hard[0]?.code).toBe("ROW_UNEXPECTED");
  });
});

describe("golden comparison against the sample duty arrangement sheets", () => {
  const sheetDates = [...new Set(sample.map((row) => row.sheet_date))].sort();

  it("the sample has two issue dates and one cancelled row", () => {
    expect(sheetDates).toEqual(["2026-10-28", "2026-10-29"]);
    expect(sample.filter((row) => row.kind === "cancelled")).toHaveLength(1);
  });

  it.each(sheetDates)("sheet %s has no hard difference", (sheetDate) => {
    const expected = sample.filter((row) => row.sheet_date === sheetDate && row.kind !== "cancelled");
    const actual = buildForSheetDate(sheetDate);

    const comparison = compareSheetRows(expected, actual.rows);
    expect(comparison.hard).toEqual([]);
    expect(comparison.matches).toBe(true);
  });

  it("every remaining difference is an unexplained remark, never a duty", () => {
    const expected = sample.filter((row) => row.kind !== "cancelled");
    const actual = sheetDates.flatMap((sheetDate) => buildForSheetDate(sheetDate).rows);

    const comparison = compareSheetRows(expected, actual);
    expect(comparison.hard).toEqual([]);
    expect(comparison.soft.length).toBeGreaterThan(0);
    expect(comparison.soft.every((difference) => difference.field === "remark")).toBe(true);
    expect(comparison.soft).toHaveLength(19);
  });

  it("declares the cancelled row as unavailable instead of hiding it", () => {
    const sheetDate = "2026-10-28";
    const result = buildForSheetDate(sheetDate);

    expect(result.warnings.map((warning) => warning.code)).toContain(
      SHEET_WARNING_CODES.CANCELLED_ROWS_UNAVAILABLE,
    );
  });
});
