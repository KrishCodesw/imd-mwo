import { describe, expect, it } from "vitest";
import {
  SHEET_WARNING_CODES,
  buildSheetRows,
  sheetRowKey,
  type SheetRosterEntry,
  type SheetStaff,
} from "../src/sheet.js";

const staff: SheetStaff[] = [
  { id: "aarti", name: "Aarti Thakur", designation: "Meteorologist-A", group: "Meteorologist" },
  { id: "amit", name: "Amit Kumar", designation: "Meteorologist-A", group: "Meteorologist" },
  { id: "amol", name: "Amol Karawade", designation: "MTS", group: "Support" },
];

const roster: SheetRosterEntry[] = [
  { staff_id: "aarti", date: "2026-10-29", location: "MWO", duty: "E", source: "roster" },
  { staff_id: "amit", date: "2026-10-29", location: "MWO", duty: "E", source: "roster" },
  { staff_id: "amol", date: "2026-10-29", location: "MWO", duty: "N", source: "cover" },
];

describe("buildSheetRows", () => {
  it("copies roster duties and marks the row kind from the entry source", () => {
    const result = buildSheetRows({ sheet_date: "2026-10-28", staff, roster });

    expect(result.rows.map((row) => row.kind)).toEqual(["roster", "roster", "cover"]);
    expect(result.rows.map((row) => row.duty)).toEqual(["E", "E", "N"]);
  });

  it("replaces the roster row with a leave row when leave is approved", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster,
      leave: [{ staff_id: "amit", date: "2026-10-29", leave_type: "Restricted Holiday", vacated_duty: "E" }],
    });

    const amitRows = result.rows.filter((row) => row.name === "Amit Kumar");
    expect(amitRows).toHaveLength(1);
    expect(amitRows[0]).toMatchObject({
      kind: "leave",
      duty: "E",
      leave_type: "Restricted Holiday",
      location: "MWO",
      date: "2026-10-29",
    });
  });

  it("keeps an existing cover row as cover when leave is approved over it", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster,
      leave: [{ staff_id: "amol", date: "2026-10-29", leave_type: "Casual Leave", vacated_duty: "N" }],
    });

    expect(result.rows.find((row) => row.name === "Amol Karawade")).toMatchObject({
      kind: "leave",
      duty: "N",
      leave_type: "Casual Leave",
    });
  });

  it("never rewrites a duty code or a leave type", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster: [{ staff_id: "aarti", date: "2026-10-29", location: "Juhu", duty: "D1", source: "roster" }],
      leave: [{ staff_id: "aarti", date: "2026-10-29", leave_type: "Compensatory Leave", vacated_duty: "D1" }],
    });

    expect(result.rows[0]).toMatchObject({ duty: "D1", leave_type: "Compensatory Leave" });
  });

  it("treats a roster entry with source leave as a leave row even without a leave record", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster: [{ staff_id: "amit", date: "2026-10-29", location: "MWO", duty: "M", source: "leave" }],
    });

    expect(result.rows[0]).toMatchObject({ kind: "leave", leave_type: null });
  });

  it("warns when approved leave has no roster entry instead of inventing a location", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster: [],
      leave: [{ staff_id: "aarti", date: "2026-10-30", leave_type: "Earned Leave", vacated_duty: "M" }],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.warnings.map((warning) => warning.code)).toContain(
      SHEET_WARNING_CODES.LEAVE_ROW_WITHOUT_ROSTER_ENTRY,
    );
  });

  it("uses the first leave record and reports a duplicate", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff: [staff[1]!],
      roster: [roster[1]!],
      leave: [
        { staff_id: "amit", date: "2026-10-29", leave_type: "Casual Leave", vacated_duty: "E" },
        { staff_id: "amit", date: "2026-10-29", leave_type: "Earned Leave", vacated_duty: "E" },
      ],
    });

    expect(result.rows[0]?.leave_type).toBe("Casual Leave");
    expect(result.warnings.map((warning) => warning.code)).toContain(
      SHEET_WARNING_CODES.DUPLICATE_LEAVE_BLOCK,
    );
  });

  it("skips an unknown staff member and reports it once", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster: [
        { staff_id: "ghost", date: "2026-10-29", location: "MWO", duty: "M", source: "roster" },
        { staff_id: "ghost", date: "2026-10-30", location: "MWO", duty: "M", source: "roster" },
      ],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.warnings.filter((warning) => warning.code === SHEET_WARNING_CODES.UNKNOWN_STAFF))
      .toHaveLength(1);
  });

  it("skips an unconfirmed designation instead of inventing one", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff: [{ id: "new", name: "New Person", designation: "Consultant" }],
      roster: [{ staff_id: "new", date: "2026-10-29", location: "MWO", duty: "M", source: "roster" }],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.warnings.map((warning) => warning.code)).toContain(
      SHEET_WARNING_CODES.UNKNOWN_DESIGNATION,
    );
  });

  it("states that cancelled rows are unavailable until the cover ledger exists", () => {
    const result = buildSheetRows({ sheet_date: "2026-10-28", staff, roster });

    expect(result.warnings).toContainEqual({
      code: SHEET_WARNING_CODES.CANCELLED_ROWS_UNAVAILABLE,
      message: "Cancelled rows need the cover and swap ledger (Issue #10), so none are shown.",
    });
  });

  it("adds supplied cancelled rows and drops the cancelled warning", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster,
      cancelledRows: [{
        sheet_date: "2026-10-28",
        location: "Juhu",
        date: "2026-10-29",
        name: "Aarti Thakur",
        designation: "Meteorologist-A",
        duty: "EJ",
        leave_type: null,
        remark: "Cancelled",
        kind: "cancelled",
      }],
    });

    expect(result.rows.some((row) => row.kind === "cancelled")).toBe(true);
    expect(result.warnings.map((warning) => warning.code)).not.toContain(
      SHEET_WARNING_CODES.CANCELLED_ROWS_UNAVAILABLE,
    );
  });

  it("filters by duty date and location", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster: [
        ...roster,
        { staff_id: "aarti", date: "2026-10-30", location: "Juhu", duty: "EJ", source: "roster" },
      ],
      dates: ["2026-10-30"],
      location: "Juhu",
    });

    expect(result.rows).toHaveLength(1);
    expect(sheetRowKey(result.rows[0]!)).toBe("2026-10-30|Juhu|Aarti Thakur");
  });

  it("skips a duty code the sheet contract does not list and reports it", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff: [staff[0]!],
      roster: [
        { staff_id: "aarti", date: "2026-10-29", location: "MWO", duty: "X", source: "roster" },
        { staff_id: "aarti", date: "2026-10-30", location: "MWO", duty: "X", source: "roster" },
      ],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.warnings.filter((warning) => warning.code === SHEET_WARNING_CODES.DUTY_CODE_NOT_IN_CONTRACT))
      .toHaveLength(1);
  });

  it("leaves the leave column empty when a leave type is outside the contract", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff: [staff[1]!],
      roster: [roster[1]!],
      leave: [{ staff_id: "amit", date: "2026-10-29", leave_type: "CH", vacated_duty: "E" }],
    });

    expect(result.rows[0]).toMatchObject({ kind: "leave", leave_type: null });
    expect(result.warnings.map((warning) => warning.code)).toContain(
      SHEET_WARNING_CODES.LEAVE_TYPE_NOT_IN_CONTRACT,
    );
  });

  it("writes a cover remark from the approved ledger link", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster,
      coverLinks: [{
        staff_id: "amol",
        date: "2026-10-29",
        vacated_duty: "N",
        vacated_date: "2026-10-29",
        reason: "Approved leave",
      }],
      cancelledRows: [],
    });

    expect(result.rows.find((row) => row.name === "Amol Karawade")).toMatchObject({
      kind: "cover",
      remark: "In place of N of 29-10-2026 — Approved leave",
    });
    expect(result.warnings.map((warning) => warning.code)).not.toContain(
      SHEET_WARNING_CODES.COVER_REMARKS_UNAVAILABLE,
    );
  });

  it("warns when a cover row has no ledger link once cover links are supplied", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster,
      coverLinks: [],
      cancelledRows: [],
    });

    expect(result.warnings).toContainEqual({
      code: SHEET_WARNING_CODES.COVER_REMARKS_UNAVAILABLE,
      message: "Cover row for staff amol on 2026-10-29 has no ledger link, so the replaced duty and reason are unknown.",
    });
  });

  it("sorts rows by date, location and name deterministically", () => {
    const result = buildSheetRows({
      sheet_date: "2026-10-28",
      staff,
      roster: [
        { staff_id: "amol", date: "2026-10-30", location: "MWO", duty: "N", source: "roster" },
        { staff_id: "aarti", date: "2026-10-29", location: "MWO", duty: "E", source: "roster" },
        { staff_id: "amit", date: "2026-10-29", location: "Juhu", duty: "EJ", source: "roster" },
      ],
    });

    expect(result.rows.map(sheetRowKey)).toEqual([
      "2026-10-29|Juhu|Amit Kumar",
      "2026-10-29|MWO|Aarti Thakur",
      "2026-10-30|MWO|Amol Karawade",
    ]);
  });
});
