import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildRosterWorkbook,
  monthDays,
  ROSTER_EXPORT_MIME,
  rosterExportFilename,
  type RosterExportEntry,
} from "../src/excel.js";

const MONTH = "2026-10";

function entry(overrides: Partial<RosterExportEntry> & Pick<RosterExportEntry, "staff_id" | "date" | "duty">): RosterExportEntry {
  return {
    name: overrides.staff_id,
    designation: "Meteorologist-A",
    group: "Meteorologist",
    location: "MWO",
    ...overrides,
  };
}

const entries: RosterExportEntry[] = [
  entry({ staff_id: "aarti-thakur", name: "Aarti Thakur", date: "2026-10-01", duty: "E" }),
  entry({ staff_id: "aarti-thakur", name: "Aarti Thakur", date: "2026-10-02", duty: "OFF" }),
  entry({ staff_id: "amit-kumar", name: "Amit Kumar", designation: "MTS", date: "2026-10-01", duty: "-" }),
  entry({ staff_id: "amol-karawade", name: "Amol Karawade", designation: "MTS", date: "2026-10-01", duty: "N", location: "Juhu" }),
];

async function readWorkbook(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook;
}

function cellText(sheet: ExcelJS.Worksheet, row: number, column: number): string {
  const value = sheet.getCell(row, column).value;
  return value === null || value === undefined ? "" : String(value);
}

describe("roster Excel export", () => {
  it("covers every day of the requested month", () => {
    expect(monthDays(MONTH)).toHaveLength(31);
    expect(monthDays(MONTH)[0]).toBe("2026-10-01");
    expect(monthDays(MONTH).at(-1)).toBe("2026-10-31");
    expect(monthDays("2026-02")).toHaveLength(28);
  });

  it("offers the spreadsheet content type and a month-stamped filename", () => {
    expect(ROSTER_EXPORT_MIME).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(rosterExportFilename(MONTH)).toBe("duty-roster-2026-10.xlsx");
  });

  it("writes one worksheet per location in MWO then Juhu order", async () => {
    const workbook = await readWorkbook(await buildRosterWorkbook(entries, { month: MONTH }));
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["MWO", "Juhu"]);
  });

  it("mirrors the roster grid with a staff row and one column per day", async () => {
    const workbook = await readWorkbook(await buildRosterWorkbook(entries, { month: MONTH }));
    const sheet = workbook.getWorksheet("MWO")!;

    expect(cellText(sheet, 1, 1)).toBe("Duty roster — October 2026 — MWO");
    expect(cellText(sheet, 2, 1)).toBe("Staff");
    expect(cellText(sheet, 2, 2)).toBe("Designation");
    expect(cellText(sheet, 2, 3)).toBe("Group");
    expect(cellText(sheet, 2, 4)).toBe("01 Thu");
    expect(cellText(sheet, 2, 5)).toBe("02 Fri");
    expect(cellText(sheet, 2, 34)).toBe("31 Sat");

    // Staff are sorted by name, so the first data row is Aarti Thakur.
    expect(cellText(sheet, 3, 1)).toBe("Aarti Thakur");
    expect(cellText(sheet, 3, 2)).toBe("Meteorologist-A");
    expect(cellText(sheet, 3, 3)).toBe("Meteorologist");
    expect(cellText(sheet, 3, 4)).toBe("E");
    expect(cellText(sheet, 3, 5)).toBe("OFF");
  });

  it("copies duty codes verbatim and leaves unrecorded days blank", async () => {
    const workbook = await readWorkbook(await buildRosterWorkbook(entries, { month: MONTH }));
    const sheet = workbook.getWorksheet("MWO")!;

    const amitRow = 4;
    expect(cellText(sheet, amitRow, 1)).toBe("Amit Kumar");
    expect(cellText(sheet, amitRow, 4)).toBe("-");
    // 2026-10-03 has no entry: blank, not an invented code.
    expect(cellText(sheet, amitRow, 6)).toBe("");
  });

  it("keeps locations apart instead of merging their cells", async () => {
    const workbook = await readWorkbook(await buildRosterWorkbook(entries, { month: MONTH }));
    const juhu = workbook.getWorksheet("Juhu")!;

    expect(cellText(juhu, 2, 4)).toBe("01 Thu");
    expect(cellText(juhu, 3, 1)).toBe("Amol Karawade");
    expect(cellText(juhu, 3, 4)).toBe("N");
    expect(juhu.rowCount).toBe(3);
  });

  it("joins repeated duties for the same staff, date and location", async () => {
    const workbook = await readWorkbook(await buildRosterWorkbook([
      entry({ staff_id: "aarti-thakur", name: "Aarti Thakur", date: "2026-10-01", duty: "M" }),
      entry({ staff_id: "aarti-thakur", name: "Aarti Thakur", date: "2026-10-01", duty: "N" }),
    ], { month: MONTH }));

    expect(cellText(workbook.getWorksheet("MWO")!, 3, 4)).toBe("M / N");
  });

  it("still produces a valid workbook for an empty month", async () => {
    const workbook = await readWorkbook(await buildRosterWorkbook([], { month: MONTH }));
    const sheet = workbook.worksheets[0]!;

    expect(sheet.name).toBe("Roster");
    expect(cellText(sheet, 2, 1)).toBe("Staff");
    expect(cellText(sheet, 2, 34)).toBe("31 Sat");
    expect(sheet.rowCount).toBe(2);
  });
});
