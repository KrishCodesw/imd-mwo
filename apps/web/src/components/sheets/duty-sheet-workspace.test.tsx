// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuthContextValue } from "@/lib/auth/provider";
import { RosterApiError } from "@/lib/api/request";
import { currentMonthKey, monthLabelFromKey } from "@/lib/leave/calendar";
import type { AuditEvent, SheetDocument } from "@/lib/sheets/types";

const authState = vi.hoisted(() => ({
  value: null as unknown as AuthContextValue,
}));

const sheetsApi = vi.hoisted(() => ({
  generateSheet: vi.fn(),
  fetchSheet: vi.fn(),
  submitRosterMonth: vi.fn(),
  fetchAuditEvents: vi.fn(),
  openPrintableSheet: vi.fn(),
}));

const exportApi = vi.hoisted(() => ({
  downloadRosterExport: vi.fn(),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => authState.value,
}));

vi.mock("@/lib/sheets/api", () => ({
  generateSheet: sheetsApi.generateSheet,
  fetchSheet: sheetsApi.fetchSheet,
  submitRosterMonth: sheetsApi.submitRosterMonth,
  fetchAuditEvents: sheetsApi.fetchAuditEvents,
  openPrintableSheet: sheetsApi.openPrintableSheet,
}));

vi.mock("@/lib/roster/export", () => ({
  downloadRosterExport: exportApi.downloadRosterExport,
}));

import { DutySheetWorkspace, sortSheetRows } from "@/components/sheets/duty-sheet-workspace";

const MONTH = currentMonthKey();
const MONTH_LABEL = monthLabelFromKey(MONTH);

const sheet: SheetDocument = {
  sheet_id: "sheet-1",
  sheet_date: "2026-10-28",
  month: MONTH,
  location: null,
  generated_at: "2026-10-28T06:30:00.000Z",
  generated_by: "admin@mwo.local",
  rows: [
    {
      sheet_date: "2026-10-28",
      location: "MWO",
      date: "2026-10-29",
      name: "Aarti Thakur",
      designation: "Meteorologist-A",
      duty: "E",
      leave_type: null,
      remark: "",
      kind: "roster",
    },
    {
      sheet_date: "2026-10-28",
      location: "MWO",
      date: "2026-10-29",
      name: "Amit Kumar",
      designation: "Meteorologist-A",
      duty: "M",
      leave_type: "Casual Leave",
      remark: "",
      kind: "leave",
    },
    {
      sheet_date: "2026-10-28",
      location: "Juhu",
      date: "2026-10-29",
      name: "Amol Karawade",
      designation: "MTS",
      duty: "N",
      leave_type: null,
      remark: "In place of M of 29-10-2026",
      kind: "cover",
    },
  ],
  warnings: [
    {
      code: "CANCELLED_ROWS_UNAVAILABLE",
      message: "Cancelled rows need the cover and swap ledger.",
    },
  ],
  source: {
    rules_version: "docs/rules.md working baseline 1.0",
    roster_version: null,
    roster_month: MONTH,
  },
};

const auditEvents: AuditEvent[] = [
  {
    id: "event-2",
    occurred_at: "2026-10-28T06:31:00.000Z",
    actor: { id: "user-admin", email: "admin@mwo.local", role: "ADMIN" },
    action: "sheet_generated",
    target_type: "generated_sheet",
    target_id: "sheet-1",
    before: null,
    after: null,
    reason: null,
    source: "api",
  },
  {
    id: "event-1",
    occurred_at: "2026-10-28T06:30:00.000Z",
    actor: { id: "user-leave", email: null, role: null },
    action: "leave_approved",
    target_type: "leave_request",
    target_id: "leave-1",
    before: null,
    after: null,
    reason: null,
    source: "leave_decision",
  },
];

function authValue(role: "ADMIN" | "EMPLOYEE"): AuthContextValue {
  return {
    user: {
      id: "user-1",
      email: role === "ADMIN" ? "admin@mwo.local" : "aarti@mwo.local",
      name: role === "ADMIN" ? "Admin User" : "Aarti Thakur",
      role,
      permissions: role === "ADMIN"
        ? ["roster:read", "roster:write", "sheet:read", "sheet:generate", "audit:read"]
        : ["roster:read", "leave:read", "leave:write"],
      staff_id: role === "ADMIN" ? null : "aarti-thakur",
    },
    status: "authenticated",
    canWriteRoster: role === "ADMIN",
    canWriteLeave: true,
    canApproveLeave: role === "ADMIN",
    canWriteAttendance: role === "ADMIN",
    canReadCover: role === "ADMIN",
    canWriteCover: role === "ADMIN",
    canApproveCover: role === "ADMIN",
    login: vi.fn(),
    logout: vi.fn(),
    logoutEverywhere: vi.fn(),
  };
}

async function renderWorkspace(role: "ADMIN" | "EMPLOYEE" = "ADMIN") {
  authState.value = authValue(role);
  render(<DutySheetWorkspace />);
  await screen.findByRole("heading", { name: "Duty sheet" });
}

describe("DutySheetWorkspace", () => {
  beforeEach(() => {
    sheetsApi.fetchAuditEvents.mockResolvedValue(auditEvents);
    sheetsApi.generateSheet.mockResolvedValue(sheet);
    sheetsApi.submitRosterMonth.mockResolvedValue({
      month: MONTH,
      submitted_at: "2026-10-28T06:30:00.000Z",
      submitted_by: "admin@mwo.local",
      entry_count: 12,
      audit_event_id: "event-1",
    });
    sheetsApi.openPrintableSheet.mockResolvedValue(undefined);
    exportApi.downloadRosterExport.mockResolvedValue(`duty-roster-${MONTH}.xlsx`);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps the sheet restricted to administrators", async () => {
    await renderWorkspace("EMPLOYEE");

    expect(screen.getByRole("heading", { name: "Administrators only" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Generate sheet" })).toBeNull();
    expect(sheetsApi.generateSheet).not.toHaveBeenCalled();
  });

  it("generates a sheet and shows every row with its kind", async () => {
    const user = userEvent.setup();
    await renderWorkspace();

    await user.click(screen.getByRole("button", { name: "Generate sheet" }));

    await screen.findByText("Aarti Thakur");
    expect(sheetsApi.generateSheet).toHaveBeenCalledWith(MONTH);
    expect(screen.getByText("Casual Leave")).toBeTruthy();
    expect(screen.getByText("In place of M of 29-10-2026")).toBeTruthy();
    expect(screen.getByText("Roster")).toBeTruthy();
    expect(screen.getAllByText("Leave").length).toBeGreaterThan(0);
    expect(screen.getByText("Cover")).toBeTruthy();
    expect(screen.getByText(`Generated a sheet for ${MONTH_LABEL} with 3 rows.`)).toBeTruthy();
  });

  it("renders generation warnings verbatim instead of hiding them", async () => {
    const user = userEvent.setup();
    await renderWorkspace();

    await user.click(screen.getByRole("button", { name: "Generate sheet" }));

    await screen.findByText("CANCELLED_ROWS_UNAVAILABLE");
    expect(screen.getByText(/Cancelled rows need the cover and swap ledger\./)).toBeTruthy();
  });

  it("opens the printable sheet only after a sheet exists", async () => {
    const user = userEvent.setup();
    await renderWorkspace();

    const printButton = screen.getByRole("button", { name: "Print / Save as PDF" }) as HTMLButtonElement;
    expect(printButton.disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: "Generate sheet" }));
    await screen.findByText("Aarti Thakur");
    await user.click(screen.getByRole("button", { name: "Print / Save as PDF" }));

    await waitFor(() => {
      expect(sheetsApi.openPrintableSheet).toHaveBeenCalledWith("sheet-1");
    });
  });

  it("submits the roster month with the optional note", async () => {
    const user = userEvent.setup();
    await renderWorkspace();

    await user.type(
      screen.getByLabelText("Submission note (optional)"),
      "October approved",
    );
    await user.click(screen.getByRole("button", { name: "Submit month" }));

    await screen.findByText(/submitted by admin@mwo\.local \(12 entries\)\./);
    expect(sheetsApi.submitRosterMonth).toHaveBeenCalledWith(MONTH, "October approved");
  });

  it("downloads the roster as an Excel workbook", async () => {
    const user = userEvent.setup();
    await renderWorkspace();

    await user.click(screen.getByRole("button", { name: "Export to Excel" }));

    await screen.findByText(
      `Exported the roster for ${MONTH_LABEL} as duty-roster-${MONTH}.xlsx.`,
    );
    expect(exportApi.downloadRosterExport).toHaveBeenCalledWith(MONTH);
  });

  it("shows the audit history with the actor and the event source", async () => {
    await renderWorkspace();

    await screen.findByText("Sheet generated");
    expect(sheetsApi.fetchAuditEvents).toHaveBeenCalledWith(
      { month: MONTH, limit: 100 },
      expect.anything(),
    );
    expect(screen.getByText("Leave approved")).toBeTruthy();
    expect(screen.getByText("admin@mwo.local")).toBeTruthy();
    expect(screen.getByText("leave record")).toBeTruthy();
  });

  it("surfaces an API error instead of pretending the sheet was generated", async () => {
    const user = userEvent.setup();
    sheetsApi.generateSheet.mockRejectedValue(
      new RosterApiError("Roster change violates one or more validation rules.", {
        code: "VALIDATION_ERROR",
        status: 400,
      }),
    );
    await renderWorkspace();

    await user.click(screen.getByRole("button", { name: "Generate sheet" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Roster change violates one or more validation rules.");
    expect(alert.textContent).toContain("VALIDATION_ERROR");
    expect(screen.queryByText("Aarti Thakur")).toBeNull();
  });
});

describe("sortSheetRows", () => {
  it("orders rows by date, then location, then staff name", () => {
    const ordered = sortSheetRows([
      { ...sheet.rows[2]!, date: "2026-10-30" },
      { ...sheet.rows[2]!, date: "2026-10-29" },
      { ...sheet.rows[0]!, date: "2026-10-29" },
    ]);

    expect(ordered.map((row) => `${row.date} ${row.location} ${row.name}`)).toEqual([
      "2026-10-29 MWO Aarti Thakur",
      "2026-10-29 Juhu Amol Karawade",
      "2026-10-30 Juhu Amol Karawade",
    ]);
  });
});
