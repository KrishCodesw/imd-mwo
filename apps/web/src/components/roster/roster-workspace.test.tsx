// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuthContextValue } from "@/lib/auth/provider";
import type { MonthlyRoster } from "@/lib/api/types";

const authState = vi.hoisted(() => ({
  value: null as unknown as AuthContextValue,
}));

const rosterApi = vi.hoisted(() => ({
  fetchMonthlyRoster: vi.fn(),
  createRosterEntry: vi.fn(),
  updateRosterEntry: vi.fn(),
  deleteRosterEntry: vi.fn(),
  fetchLeaveBlocks: vi.fn(),
  fetchAttendance: vi.fn(),
  fetchAttendanceStatuses: vi.fn(),
  saveAttendance: vi.fn(),
  clearAttendance: vi.fn(),
}));

const exportApi = vi.hoisted(() => ({
  downloadRosterExport: vi.fn(),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => authState.value,
}));

vi.mock("@/lib/roster/export", () => ({
  downloadRosterExport: exportApi.downloadRosterExport,
}));

vi.mock("@/lib/attendance/api", () => ({
  fetchAttendance: rosterApi.fetchAttendance,
  fetchAttendanceStatuses: rosterApi.fetchAttendanceStatuses,
  saveAttendance: rosterApi.saveAttendance,
  clearAttendance: rosterApi.clearAttendance,
}));

vi.mock("@/lib/api/client", () => ({
  fetchMonthlyRoster: rosterApi.fetchMonthlyRoster,
  createRosterEntry: rosterApi.createRosterEntry,
  updateRosterEntry: rosterApi.updateRosterEntry,
  deleteRosterEntry: rosterApi.deleteRosterEntry,
  fetchLeaveBlocks: rosterApi.fetchLeaveBlocks,
  createAbortController: () => new AbortController(),
  RosterApiError: class RosterApiError extends Error {
    code: string;
    status: number;
    details: Array<{ path: string; message: string }> = [];

    constructor(
      message: string,
      init?: { code?: string; status?: number },
    ) {
      super(message);
      this.code = init?.code ?? "ROSTER_ERROR";
      this.status = init?.status ?? 0;
    }
  },
}));

vi.mock("@/components/roster/discoverability", async () => {
  const React = await import("react");
  return {
    Discoverability: () =>
      React.createElement("div", { "data-testid": "discoverability" }),
  };
});

import { RosterWorkspace } from "@/components/roster/roster-workspace";

const MONTH = "2026-10";
const DATE = "2026-10-30";
const DRAFT_KEY = `roster:draft:${MONTH}`;

const ATTENDANCE_STATUSES = [
  { code: "present", label: "Present", active: true, sort_order: 1, is_sample: true },
  { code: "absent", label: "Absent", active: true, sort_order: 2, is_sample: true },
  { code: "leave", label: "Leave", active: true, sort_order: 3, is_sample: true },
];

const ATTENDANCE_RECORD = {
  id: "attendance-1",
  staff_id: "aarti-thakur",
  date: DATE,
  status: "present",
  status_label: "Present",
  remark: null,
  recorded_by: "user-1",
  recorded_at: "2026-10-30T08:00:00.000Z",
  updated_at: "2026-10-30T08:00:00.000Z",
};

const roster: MonthlyRoster = {
  month: MONTH,
  days: [
    {
      date: DATE,
      location: "MWO",
      entries: [
        {
          id: "entry-1",
          staff_id: "aarti-thakur",
          name: "Aarti Thakur",
          designation: "Meteorologist-A",
          group: "Meteorologist",
          duty: "M",
          source: "roster",
        },
      ],
    },
  ],
};

function authValue(canWriteRoster: boolean): AuthContextValue {
  return {
    user: {
      id: "user-1",
      email: canWriteRoster ? "admin@mwo.local" : "employee@mwo.local",
      name: canWriteRoster ? "Admin User" : "Employee User",
      role: canWriteRoster ? "ADMIN" : "EMPLOYEE",
      permissions: canWriteRoster
        ? [
            "roster:read",
            "roster:write",
            "attendance:read",
            "attendance:write",
            "attendance:manage",
          ]
        : ["roster:read", "staff:read:self", "attendance:read"],
      staff_id: canWriteRoster ? null : "aarti-thakur",
    },
    status: "authenticated",
    canWriteRoster,
    canWriteLeave: canWriteRoster,
    canApproveLeave: canWriteRoster,
    canWriteAttendance: canWriteRoster,
    canReadCover: canWriteRoster,
    canWriteCover: canWriteRoster,
    canApproveCover: canWriteRoster,
    login: vi.fn(),
    logout: vi.fn(),
    logoutEverywhere: vi.fn(),
  };
}

function seedDraft(): void {
  localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      actions: [
        {
          type: "create",
          id: "draft-1",
          staffId: "aarti-thakur",
          date: DATE,
          location: "MWO",
          duty: "OFF",
        },
      ],
    }),
  );
  localStorage.setItem(
    `${DRAFT_KEY}:meta`,
    JSON.stringify({ savedAt: Date.now() }),
  );
}

async function renderWorkspace(canWriteRoster: boolean) {
  authState.value = authValue(canWriteRoster);
  render(<RosterWorkspace initialDate={DATE} />);
  await screen.findAllByText("Aarti Thakur");
}

function rosterCell(): HTMLElement {
  return screen.getByTitle(`Aarti Thakur, ${DATE}`);
}

describe("RosterWorkspace read-only access", () => {
  beforeEach(() => {
    localStorage.clear();
    rosterApi.fetchMonthlyRoster.mockResolvedValue(roster);
    rosterApi.fetchLeaveBlocks.mockResolvedValue([]);
    rosterApi.fetchAttendance.mockResolvedValue([]);
    rosterApi.fetchAttendanceStatuses.mockResolvedValue(ATTENDANCE_STATUSES);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("still offers the Excel export to a read-only user", async () => {
    exportApi.downloadRosterExport.mockResolvedValue(`duty-roster-${MONTH}.xlsx`);
    await renderWorkspace(false);

    await userEvent.click(screen.getByRole("button", { name: "Export to Excel" }));

    await waitFor(() => {
      expect(exportApi.downloadRosterExport).toHaveBeenCalledWith(MONTH);
    });
  });

  it("hides every roster write control from a user without roster:write", async () => {
    await renderWorkspace(false);

    expect(screen.getByText("Read-only access")).toBeTruthy();
    expect(
      screen.getByText("You can view the roster but not change it."),
    ).toBeTruthy();
    expect(screen.queryByText("Edit mode")).toBeNull();
    expect(screen.queryByText("Apply template")).toBeNull();
    expect(screen.queryByTestId("discoverability")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /remove staged addition/i }),
    ).toBeNull();
  });

  it("does not expose cell editing or staged drafts to a read-only user", async () => {
    seedDraft();
    await renderWorkspace(false);

    const cell = rosterCell();
    expect(within(cell).queryAllByRole("button")).toHaveLength(0);
    expect(within(cell).queryByText(/pending/i)).toBeNull();
    expect(screen.queryByText("OFF")).toBeNull();
  });

  it("ignores edit and undo shortcuts for a read-only user", async () => {
    const user = userEvent.setup();
    await renderWorkspace(false);

    await user.click(rosterCell());
    await user.keyboard("{Control>}k{/Control}");
    await user.keyboard("{Control>}z{/Control}");

    const cell = rosterCell();
    expect(within(cell).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText("Edit mode")).toBeNull();
    expect(rosterApi.createRosterEntry).not.toHaveBeenCalled();
    expect(rosterApi.updateRosterEntry).not.toHaveBeenCalled();
    expect(rosterApi.deleteRosterEntry).not.toHaveBeenCalled();
  });
});

describe("RosterWorkspace admin access", () => {
  beforeEach(() => {
    localStorage.clear();
    rosterApi.fetchMonthlyRoster.mockResolvedValue(roster);
    rosterApi.fetchLeaveBlocks.mockResolvedValue([]);
    rosterApi.fetchAttendance.mockResolvedValue([]);
    rosterApi.fetchAttendanceStatuses.mockResolvedValue(ATTENDANCE_STATUSES);
    exportApi.downloadRosterExport.mockResolvedValue(`duty-roster-${MONTH}.xlsx`);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("downloads the month as an Excel workbook from the toolbar", async () => {
    await renderWorkspace(true);

    await userEvent.click(screen.getByRole("button", { name: "Export to Excel" }));

    await waitFor(() => {
      expect(exportApi.downloadRosterExport).toHaveBeenCalledWith(MONTH);
    });
    expect(screen.getByText(/Saved duty-roster-2026-10\.xlsx\./)).toBeTruthy();
  });

  it("reports an export failure without losing the roster", async () => {
    exportApi.downloadRosterExport.mockRejectedValue(new Error("Export unavailable."));
    await renderWorkspace(true);

    await userEvent.click(screen.getByRole("button", { name: "Export to Excel" }));

    await waitFor(() => {
      expect(screen.getByText(/Export unavailable\./)).toBeTruthy();
    });
    expect(screen.getAllByText("Aarti Thakur").length).toBeGreaterThan(0);
  });

  it("keeps the staged editing flow for a user with roster:write", async () => {
    const user = userEvent.setup();
    seedDraft();
    await renderWorkspace(true);

    expect(screen.queryByText("Read-only access")).toBeNull();
    expect(screen.getByText("Edit mode")).toBeTruthy();
    expect(screen.getByText("Apply template")).toBeTruthy();
    expect(screen.getByTestId("discoverability")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Edit mode" }));

    await waitFor(() => {
      expect(screen.getByText("Editing")).toBeTruthy();
    });
    expect(screen.getAllByText("OFF").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: /remove staged addition/i }),
    ).toBeTruthy();
    expect(rosterApi.createRosterEntry).not.toHaveBeenCalled();
  });
});

describe("RosterWorkspace attendance", () => {
  beforeEach(() => {
    localStorage.clear();
    rosterApi.fetchMonthlyRoster.mockResolvedValue(roster);
    rosterApi.fetchLeaveBlocks.mockResolvedValue([]);
    rosterApi.fetchAttendance.mockResolvedValue([]);
    rosterApi.fetchAttendanceStatuses.mockResolvedValue(ATTENDANCE_STATUSES);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows a recorded badge to an employee without edit controls and keeps the duty code", async () => {
    rosterApi.fetchAttendance.mockResolvedValue([ATTENDANCE_RECORD]);
    await renderWorkspace(false);

    const cell = rosterCell();
    await waitFor(() => {
      expect(within(cell).getByText("Present")).toBeTruthy();
    });
    expect(within(cell).getAllByText("M").length).toBeGreaterThan(0);
    expect(within(cell).queryByRole("button", { name: /attendance/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /record attendance/i })).toBeNull();
  });

  it("renders no badge when no attendance is recorded and never invents Present", async () => {
    await renderWorkspace(false);
    await waitFor(() => {
      expect(rosterApi.fetchAttendance).toHaveBeenCalled();
    });
    expect(screen.queryByText("Present")).toBeNull();
    expect(document.querySelector(".attendance-badge")).toBeNull();
  });

  it("lets an admin record attendance and updates the badge", async () => {
    const user = userEvent.setup();
    const absentRecord = {
      ...ATTENDANCE_RECORD,
      status: "absent",
      status_label: "Absent",
    };
    rosterApi.saveAttendance.mockResolvedValue(absentRecord);
    await renderWorkspace(true);

    const cell = rosterCell();
    // Hover chips are visible for admins; click the Absent pill directly.
    await user.click(
      within(cell).getByRole("button", {
        name: `Record attendance for Aarti Thakur on ${DATE}: Absent`,
      }),
    );

    await waitFor(() => {
      expect(rosterApi.saveAttendance).toHaveBeenCalledWith({
        staff_id: "aarti-thakur",
        date: DATE,
        status: "absent",
        remark: undefined,
      });
    });
    await waitFor(() => {
      expect(screen.getAllByText("Absent").length).toBeGreaterThan(0);
    });
    expect(within(rosterCell()).getAllByText("M").length).toBeGreaterThan(0);
  });

  it("lets an admin clear an existing attendance record", async () => {
    const user = userEvent.setup();
    rosterApi.fetchAttendance.mockResolvedValue([ATTENDANCE_RECORD]);
    rosterApi.clearAttendance.mockResolvedValue(undefined);
    await renderWorkspace(true);

    const cell = rosterCell();
    // Hover chips show the selected status pill with a ✕ clear button.
    await user.click(
      within(cell).getByRole("button", {
        name: `Clear attendance for Aarti Thakur on ${DATE}`,
      }),
    );

    await waitFor(() => {
      expect(rosterApi.clearAttendance).toHaveBeenCalledWith("aarti-thakur", DATE);
    });
    await waitFor(() => {
      // After clearing, no attendance pill should be selected in this cell.
      expect(
        rosterCell().querySelector(".attendance-hover-chip-button--selected"),
      ).toBeNull();
    });
  });

  it("keeps the approved leave marker separate from the attendance badge", async () => {
    rosterApi.fetchLeaveBlocks.mockResolvedValue([
      {
        staff_id: "aarti-thakur",
        date: DATE,
        type: "Casual Leave",
        vacated_duty: "M",
      },
    ]);
    rosterApi.fetchAttendance.mockResolvedValue([
      { ...ATTENDANCE_RECORD, status: "present", status_label: "Present" },
    ]);
    await renderWorkspace(false);

    const cell = rosterCell();
    await waitFor(() => {
      expect(within(cell).getByText(/Leave · Casual Leave/)).toBeTruthy();
      expect(within(cell).getByText("Present")).toBeTruthy();
    });
    expect(within(cell).getAllByText("M").length).toBeGreaterThan(0);
  });

  it("shows an unavailable notice instead of an empty state when attendance fails", async () => {
    rosterApi.fetchAttendance.mockRejectedValue(new Error("Network down"));
    await renderWorkspace(false);

    await waitFor(() => {
      expect(screen.getByText(/Attendance unavailable/)).toBeTruthy();
    });
    expect(screen.queryByText("Present")).toBeNull();
    expect(screen.getAllByText("Aarti Thakur").length).toBeGreaterThan(0);
  });
});
