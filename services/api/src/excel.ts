/**
 * Excel export of a monthly duty roster (Issue #9, SHEET-014).
 *
 * The workbook mirrors the on-screen roster grid rather than introducing a new
 * layout: one worksheet per duty location, one row per staff member and one
 * column per day of the month. Each cell holds the duty code recorded in
 * `roster_entries`, copied verbatim.
 *
 * Nothing is inferred. A day with no entry stays blank instead of receiving
 * `-`, `OFF` or any other code, because those codes have confirmed meanings in
 * `docs/rules.md` and are not synonyms for "no data". Leave does not appear
 * here: the roster export is the roster, and leave belongs to the duty
 * arrangement sheet.
 */

import ExcelJS from "exceljs";

/** One roster cell, already flattened out of the roster view. */
export type RosterExportEntry = {
  staff_id: string;
  name: string;
  designation: string;
  group: string;
  date: string;
  location: string;
  duty: string;
};

export type RosterExportOptions = {
  month: string;
};

const MONTH_LABELS = [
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
];

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Preferred worksheet order. Unknown locations follow alphabetically. */
const LOCATION_ORDER = ["MWO", "Juhu"];

export const ROSTER_EXPORT_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function rosterExportFilename(month: string): string {
  return "duty-roster-" + month + ".xlsx";
}

/**
 * Every day of the month, as ISO date strings. The grid always covers the whole
 * month so an export of a partially filled roster still shows the dates that
 * have no entry.
 */
export function monthDays(month: string): string[] {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Array.from({ length: daysInMonth }, (_unused, index) =>
    month + "-" + String(index + 1).padStart(2, "0"));
}

function dayLabel(date: string): string {
  const day = Number(date.slice(8, 10));
  const weekday = WEEKDAY_LABELS[new Date(date + "T00:00:00.000Z").getUTCDay()];
  return String(day).padStart(2, "0") + " " + weekday;
}

function monthLabel(month: string): string {
  const [yearText, monthText] = month.split("-");
  return (MONTH_LABELS[Number(monthText) - 1] ?? monthText) + " " + yearText;
}

/**
 * Worksheet names are limited to 31 characters and may not contain any of
 * `[ ] : * ? / \`. Locations are already safe, but a future location must not
 * corrupt the workbook, so the name is sanitised instead of trusted.
 */
function sheetName(location: string): string {
  const cleaned = location.replace(/[[\]:*?/\\]/g, " ").trim();
  return (cleaned.length === 0 ? "Location" : cleaned).slice(0, 31);
}

type LocationGroup = {
  location: string;
  entries: RosterExportEntry[];
};

function groupByLocation(entries: RosterExportEntry[]): LocationGroup[] {
  const groups = new Map<string, RosterExportEntry[]>();
  for (const entry of entries) {
    const existing = groups.get(entry.location);
    if (existing) {
      existing.push(entry);
    } else {
      groups.set(entry.location, [entry]);
    }
  }

  return [...groups.entries()]
    .sort((left, right) => {
      const leftIndex = LOCATION_ORDER.indexOf(left[0]);
      const rightIndex = LOCATION_ORDER.indexOf(right[0]);
      if (leftIndex !== -1 && rightIndex !== -1) return leftIndex - rightIndex;
      if (leftIndex !== -1) return -1;
      if (rightIndex !== -1) return 1;
      return left[0].localeCompare(right[0]);
    })
    .map(([location, locationEntries]) => ({ location, entries: locationEntries }));
}

type StaffRow = {
  staff_id: string;
  name: string;
  designation: string;
  group: string;
};

function staffRows(entries: RosterExportEntry[]): StaffRow[] {
  const staff = new Map<string, StaffRow>();
  for (const entry of entries) {
    if (staff.has(entry.staff_id)) continue;
    staff.set(entry.staff_id, {
      staff_id: entry.staff_id,
      name: entry.name,
      designation: entry.designation,
      group: entry.group,
    });
  }

  return [...staff.values()].sort((left, right) =>
    left.name.localeCompare(right.name, "en") || left.staff_id.localeCompare(right.staff_id));
}

/**
 * Duty codes for one staff member and date. The database has no unique
 * constraint on staff+date+location, so a repeated entry is joined rather than
 * silently dropped: losing a recorded duty would be worse than an unusual cell.
 */
function dutiesByStaffAndDate(entries: RosterExportEntry[]): Map<string, Map<string, string[]>> {
  const byStaff = new Map<string, Map<string, string[]>>();
  for (const entry of entries) {
    const byDate = byStaff.get(entry.staff_id) ?? new Map<string, string[]>();
    const duties = byDate.get(entry.date) ?? [];
    duties.push(entry.duty);
    byDate.set(entry.date, duties);
    byStaff.set(entry.staff_id, byDate);
  }
  return byStaff;
}

function addLocationSheet(
  workbook: ExcelJS.Workbook,
  group: LocationGroup,
  month: string,
  dates: string[],
) {
  const sheet = workbook.addWorksheet(sheetName(group.location), {
    views: [{ state: "frozen", xSplit: 3, ySplit: 2 }],
  });

  const lastColumn = 3 + dates.length;
  sheet.mergeCells(1, 1, 1, lastColumn);
  const title = sheet.getCell(1, 1);
  title.value = "Duty roster — " + monthLabel(month) + " — " + group.location;
  title.font = { bold: true, size: 13 };

  const header = ["Staff", "Designation", "Group", ...dates.map(dayLabel)];
  header.forEach((value, index) => {
    const cell = sheet.getCell(2, index + 1);
    cell.value = value;
    cell.font = { bold: true };
  });

  const duties = dutiesByStaffAndDate(group.entries);
  staffRows(group.entries).forEach((staff, rowIndex) => {
    const row = sheet.getRow(rowIndex + 3);
    row.getCell(1).value = staff.name;
    row.getCell(2).value = staff.designation;
    row.getCell(3).value = staff.group;
    dates.forEach((date, dayIndex) => {
      const codes = duties.get(staff.staff_id)?.get(date);
      if (codes && codes.length > 0) {
        row.getCell(4 + dayIndex).value = codes.join(" / ");
      }
    });
  });

  sheet.getColumn(1).width = 26;
  sheet.getColumn(2).width = 20;
  sheet.getColumn(3).width = 16;
  for (let index = 0; index < dates.length; index += 1) {
    sheet.getColumn(4 + index).width = 9;
  }

  // Keep the grid readable when it is printed straight from the workbook.
  sheet.pageSetup.orientation = "landscape";
  sheet.pageSetup.fitToPage = true;
  sheet.pageSetup.fitToWidth = 1;
  sheet.pageSetup.fitToHeight = 0;
  sheet.headerFooter.oddFooter = "&L" + group.location + " &C" + monthLabel(month) + " &RPage &P of &N";

  return sheet;
}

/**
 * Builds the workbook and resolves to its bytes. The caller streams the buffer
 * with the `.xlsx` content type; no temporary file is written.
 */
export async function buildRosterWorkbook(
  entries: RosterExportEntry[],
  options: RosterExportOptions,
): Promise<Buffer> {
  const dates = monthDays(options.month);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MWO Duty Roster";
  workbook.created = new Date();
  workbook.title = "Duty roster " + options.month;

  const groups = groupByLocation(entries);
  if (groups.length === 0) {
    // An empty month still yields a valid workbook, so the export never fails
    // just because the roster has not been filled in yet.
    addLocationSheet(workbook, { location: "Roster", entries: [] }, options.month, dates);
  } else {
    for (const group of groups) {
      addLocationSheet(workbook, group, options.month, dates);
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
