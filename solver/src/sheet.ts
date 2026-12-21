/**
 * Duty arrangement sheet assembly.
 *
 * The sheet is built from approved data only. It never changes the roster and
 * it never guesses a duty code, a leave type or a remark: every value is copied
 * from the source record or left empty.
 *
 * Row precedence, which is a project decision recorded in `docs/assumptions.md`:
 *
 * 1. Approved leave for a staff member on a duty date replaces the roster row
 *    for that person on that date. The duty code is kept, because the sample
 *    sheets keep it, and the leave type is added.
 * 2. A roster entry with source `cover` becomes a `cover` row. When an
 *    approved cover link exists, its remark names the replaced duty and reason.
 * 3. Every other roster entry becomes a `roster` row.
 * 4. Approved cancellation rows are supplied by the cover and swap ledger
 *    (Issue #10). When the caller supplies no cancellation data, the sheet
 *    reports `CANCELLED_ROWS_UNAVAILABLE` instead of guessing.
 */

import { DUTY_CODES, LEAVE_TYPES, type Designation } from "./domain.js";

export const SHEET_KINDS = ["roster", "leave", "cover", "cancelled"] as const;
export type SheetKind = (typeof SHEET_KINDS)[number];

export type SheetLocation = "MWO" | "Juhu";

export type SheetRow = {
  sheet_date: string;
  location: SheetLocation;
  date: string;
  name: string;
  designation: Designation;
  duty: string;
  leave_type: string | null;
  remark: string;
  kind: SheetKind;
};

export type SheetStaff = {
  id: string;
  name: string;
  designation: string;
  group?: string;
};

export type SheetRosterSource = "roster" | "override" | "cover" | "leave";

export type SheetRosterEntry = {
  staff_id: string;
  date: string;
  location: SheetLocation;
  duty: string;
  source: SheetRosterSource;
};

export type SheetLeaveBlock = {
  staff_id: string;
  date: string;
  leave_type: string | null;
  vacated_duty: string | null;
};

/** One approved cover link from the cover and swap ledger (Issue #10). */
export type SheetCoverLink = {
  /** Covering staff member, matched to a roster row with source `cover`. */
  staff_id: string;
  date: string;
  vacated_staff_id?: string;
  vacated_duty: string;
  vacated_date: string;
  reason?: string | null;
};

export type SheetWarning = {
  code: string;
  message: string;
};

export type SheetDocumentSource = {
  rules_version: string;
  roster_version: string | null;
  roster_month: string;
};

/** The generated document described by `docs/contracts/sheet-document.schema.json`. */
export type SheetDocument = {
  sheet_id: string;
  sheet_date: string;
  month: string;
  location: SheetLocation | null;
  generated_at: string;
  generated_by: string;
  rows: SheetRow[];
  warnings: SheetWarning[];
  source: SheetDocumentSource;
};

export const SHEET_WARNING_CODES = {
  CANCELLED_ROWS_UNAVAILABLE: "CANCELLED_ROWS_UNAVAILABLE",
  COVER_REMARKS_UNAVAILABLE: "COVER_REMARKS_UNAVAILABLE",
  DUPLICATE_LEAVE_BLOCK: "DUPLICATE_LEAVE_BLOCK",
  DUTY_CODE_NOT_IN_CONTRACT: "DUTY_CODE_NOT_IN_CONTRACT",
  LEAVE_ROW_WITHOUT_ROSTER_ENTRY: "LEAVE_ROW_WITHOUT_ROSTER_ENTRY",
  LEAVE_TYPE_NOT_IN_CONTRACT: "LEAVE_TYPE_NOT_IN_CONTRACT",
  UNKNOWN_DESIGNATION: "UNKNOWN_DESIGNATION",
  UNKNOWN_STAFF: "UNKNOWN_STAFF",
} as const;

export type BuildSheetRowsInput = {
  /** Issue date of the sheet, not the duty date. */
  sheet_date: string;
  staff: SheetStaff[];
  roster: SheetRosterEntry[];
  /** Approved leave only. Submitted leave must not remove a duty (LEAVE-005, LEAVE-006). */
  leave?: SheetLeaveBlock[];
  /** Optional duty-date filter, for example one month of dates. */
  dates?: string[];
  location?: SheetLocation;
  /** Approved cover links from the ledger. Supplied by the API when available. */
  coverLinks?: SheetCoverLink[];
  /** Approved cancellation rows. Supplied only when a cover and swap ledger exists (Issue #10). */
  cancelledRows?: SheetRow[];
};

export type BuildSheetRowsResult = {
  rows: SheetRow[];
  warnings: SheetWarning[];
};

function staffKey(staffId: string, date: string): string {
  return staffId + "|" + date;
}

function warning(code: string, message: string): SheetWarning {
  return { code, message };
}

function isKnownDesignation(value: string): value is Designation {
  return value === "Meteorologist-A"
    || value === "Meteorologist-B"
    || value === "Scientific Assistant"
    || value === "MTS";
}

/**
 * Build the rows for one sheet. The result is deterministic: the same input
 * always produces the same rows in the same order.
 */
export function buildSheetRows(input: BuildSheetRowsInput): BuildSheetRowsResult {
  const warnings: SheetWarning[] = [];
  const staffById = new Map(input.staff.map((member) => [member.id, member]));
  const dateFilter = input.dates === undefined ? null : new Set(input.dates);

  const coverByKey = new Map<string, SheetCoverLink>();
  for (const link of input.coverLinks ?? []) {
    const key = staffKey(link.staff_id, link.date);
    if (!coverByKey.has(key)) coverByKey.set(key, link);
  }

  const leaveByKey = new Map<string, SheetLeaveBlock>();
  for (const block of input.leave ?? []) {
    const key = staffKey(block.staff_id, block.date);
    if (leaveByKey.has(key)) {
      warnings.push(warning(
        SHEET_WARNING_CODES.DUPLICATE_LEAVE_BLOCK,
        "More than one approved leave record exists for staff " + block.staff_id
          + " on " + block.date + ". The first record is used (LEAVE-014 unresolved).",
      ));
      continue;
    }
    leaveByKey.set(key, block);
  }

  const rows: SheetRow[] = [];
  const usedLeaveKeys = new Set<string>();
  const unknownStaff = new Set<string>();
  const unknownDesignation = new Set<string>();
  const unknownDuty = new Set<string>();

  for (const entry of input.roster) {
    if (dateFilter && !dateFilter.has(entry.date)) continue;
    if (input.location && entry.location !== input.location) continue;

    const member = staffById.get(entry.staff_id);
    if (!member) {
      if (!unknownStaff.has(entry.staff_id)) {
        unknownStaff.add(entry.staff_id);
        warnings.push(warning(
          SHEET_WARNING_CODES.UNKNOWN_STAFF,
          "Roster entry for unknown staff " + entry.staff_id + " was skipped.",
        ));
      }
      continue;
    }

    const key = staffKey(entry.staff_id, entry.date);
    const leaveBlock = leaveByKey.get(key);
    if (leaveBlock) usedLeaveKeys.add(key);

    if (!isKnownDesignation(member.designation)) {
      const designationKey = member.id + "|" + member.designation;
      if (!unknownDesignation.has(designationKey)) {
        unknownDesignation.add(designationKey);
        warnings.push(warning(
          SHEET_WARNING_CODES.UNKNOWN_DESIGNATION,
          "Staff " + member.name + " has an unconfirmed designation \"" + member.designation
            + "\", which the sheet contract does not list, so the row was skipped.",
        ));
      }
      continue;
    }

    const kind = rowKind(entry, leaveBlock);
    if (!(DUTY_CODES as readonly string[]).includes(entry.duty)) {
      if (!unknownDuty.has(entry.duty)) {
        unknownDuty.add(entry.duty);
        warnings.push(warning(
          SHEET_WARNING_CODES.DUTY_CODE_NOT_IN_CONTRACT,
          "Duty code \"" + entry.duty + "\" is not in the sheet contract, so the affected rows were "
            + "skipped. Confirm the code with MWO (admin question C4) before adding it.",
        ));
      }
      continue;
    }

    const coverLink = kind === "cover" ? coverByKey.get(key) : undefined;
    if (kind === "cover" && input.coverLinks !== undefined && !coverLink) {
      warnings.push(warning(
        SHEET_WARNING_CODES.COVER_REMARKS_UNAVAILABLE,
        "Cover row for staff " + entry.staff_id + " on " + entry.date
          + " has no ledger link, so the replaced duty and reason are unknown.",
      ));
    }

    rows.push({
      sheet_date: input.sheet_date,
      location: entry.location,
      date: entry.date,
      name: member.name,
      designation: member.designation,
      duty: entry.duty,
      leave_type: contractLeaveType(leaveBlock?.leave_type ?? null, warnings),
      remark: coverLink ? coverRemark(coverLink) : "",
      kind,
    });
  }

  // Approved leave that has no roster entry cannot be placed on a sheet: the
  // location is unknown. Report it instead of inventing one.
  for (const block of leaveByKey.values()) {
    if (usedLeaveKeys.has(staffKey(block.staff_id, block.date))) continue;
    if (dateFilter && !dateFilter.has(block.date)) continue;
    warnings.push(warning(
      SHEET_WARNING_CODES.LEAVE_ROW_WITHOUT_ROSTER_ENTRY,
      "Approved leave for staff " + block.staff_id + " on " + block.date
        + " has no roster entry, so the sheet cannot place it at a location.",
    ));
  }

  for (const row of input.cancelledRows ?? []) {
    if (dateFilter && !dateFilter.has(row.date)) continue;
    if (input.location && row.location !== input.location) continue;
    rows.push({ ...row, sheet_date: input.sheet_date });
  }

  if (input.cancelledRows === undefined) {
    warnings.push(warning(
      SHEET_WARNING_CODES.CANCELLED_ROWS_UNAVAILABLE,
      "Cancelled rows need the cover and swap ledger (Issue #10), so none are shown.",
    ));
  }

  if (input.coverLinks === undefined && rows.some((row) => row.kind === "cover")) {
    warnings.push(warning(
      SHEET_WARNING_CODES.COVER_REMARKS_UNAVAILABLE,
      "Cover remarks and the replaced duty need the cover and swap ledger (Issue #10).",
    ));
  }

  rows.sort(compareRows);
  return { rows, warnings };
}

/**
 * The sheet contract fixes the five leave labels seen on the sample sheets
 * (question D1/8 is open). A configured leave type outside that list would make
 * the document invalid, so it is reported and left empty instead.
 */
function contractLeaveType(value: string | null, warnings: SheetWarning[]): string | null {
  if (value === null) return null;
  if ((LEAVE_TYPES as readonly string[]).includes(value)) return value;
  warnings.push(warning(
    SHEET_WARNING_CODES.LEAVE_TYPE_NOT_IN_CONTRACT,
    "Leave type \"" + value + "\" is not in the sheet contract, so the leave column was left empty. "
      + "Confirm the leave type with MWO (question D1) before adding it.",
  ));
  return null;
}

/** Format the replaced duty and date the way the sample sheets write it. */
function coverRemark(link: SheetCoverLink): string {
  const [year, month, day] = link.vacated_date.split("-");
  const dateLabel = year && month && day ? `${day}-${month}-${year}` : link.vacated_date;
  const linkText = `In place of ${link.vacated_duty} of ${dateLabel}`;
  const reason = link.reason?.trim();
  return reason ? `${linkText} — ${reason}` : linkText;
}

function rowKind(entry: SheetRosterEntry, leaveBlock: SheetLeaveBlock | undefined): SheetKind {
  if (leaveBlock) return "leave";
  if (entry.source === "cover") return "cover";
  if (entry.source === "leave") return "leave";
  return "roster";
}

/** Stable key used by the comparison helper and by tests. */
export function sheetRowKey(row: Pick<SheetRow, "date" | "location" | "name">): string {
  return row.date + "|" + row.location + "|" + row.name;
}

function compareRows(left: SheetRow, right: SheetRow): number {
  return left.date.localeCompare(right.date)
    || left.location.localeCompare(right.location)
    || left.name.localeCompare(right.name)
    || left.duty.localeCompare(right.duty);
}
