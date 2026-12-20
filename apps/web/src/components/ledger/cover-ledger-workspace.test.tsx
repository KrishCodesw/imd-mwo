// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuthContextValue } from "@/lib/auth/provider";
import { currentMonthKey } from "@/lib/leave/calendar";
import type { DutyChange, DetectedSwap } from "@/lib/ledger/types";
import type { MonthlyRoster } from "@/lib/api/types";

const authState = vi.hoisted(() => ({
  value: null as unknown as AuthContextValue,
}));

const ledgerApi = vi.hoisted(() => ({
  fetchDutyChanges: vi.fn(),
  proposeDutyChange: vi.fn(),
  approveDutyChange: vi.fn(),
  rejectDutyChange: vi.fn(),
  cancelDutyChange: vi.fn(),
}));

const leaveApi = vi.hoisted(() => ({
  fetchStaff: vi.fn(),
}));

const rosterApi = vi.hoisted(() => ({
  fetchMonthlyRoster: vi.fn(),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => authState.value,
}));

vi.mock("@/lib/ledger/api", () => ({
  fetchDutyChanges: ledgerApi.fetchDutyChanges,
  proposeDutyChange: ledgerApi.proposeDutyChange,
  approveDutyChange: ledgerApi.approveDutyChange,
  rejectDutyChange: ledgerApi.rejectDutyChange,
  cancelDutyChange: ledgerApi.cancelDutyChange,
}));

vi.mock("@/lib/leave/api", () => ({
  fetchStaff: leaveApi.fetchStaff,
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    fetchMonthlyRoster: rosterApi.fetchMonthlyRoster,
  };
});

import { CoverLedgerWorkspace } from "@/components/ledger/cover-ledger-workspace";

const MONTH = currentMonthKey();

const roster: MonthlyRoster = {
  month: MONTH,
  days: [
    {
      date: `${MONTH}-10`,
      location: "MWO",
      entries: [
        {
          id: "entry-aarti",
          staff_id: "aarti-thakur",
          name: "Aarti Thakur",
          designation: "Meteorologist-A",
          group: "Meteorologist",
          duty: "E",
          source: "roster",
        },
      ],
    },
    {
      date: `${MONTH}-11`,
      location: "MWO",
      entries: [
        {
          id: "entry-amit",
          staff_id: "amit-kumar",
          name: "Amit Kumar",
          designation: "Meteorologist-A",
          group: "Meteorologist",
          duty: "M",
          source: "roster",
        },
      ],
    },
  ],
};

const proposedChange: DutyChange = {
  id: "change-1",
  kind: "cover",
  status: "proposed",
  reason: "Aarti is on approved leave",
  requested_by: "user-admin",
  requested_at: `${MONTH}-09T06:30:00.000Z`,
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  leave_request_id: null,
  created_at: `${MONTH}-09T06:30:00.000Z`,
  updated_at: `${MONTH}-09T06:30:00.000Z`,
  legs: [
    {
      id: "leg-1",
      position: 1,
      vacated_staff_id: "aarti-thakur",
      vacated_staff_name: "Aarti Thakur",
      vacated_date: `${MONTH}-10`,
      vacated_location: "MWO",
      vacated_duty: "E",
      vacated_entry_id: "entry-aarti",
      covering_staff_id: "amit-kumar",
      covering_staff_name: "Amit Kumar",
      covering_duty: "E",
      cover_entry_id: null,
    },
  ],
  decisions: [
    {
      id: "decision-1",
      from_status: null,
      to_status: "proposed",
      decided_by: "user-admin",
      decided_at: `${MONTH}-09T06:30:00.000Z`,
      reason: "Aarti is on approved leave",
    },
  ],
};

const approvedChange: DutyChange = {
  ...proposedChange,
  id: "change-2",
  status: "approved",
  decided_by: "user-admin",
  decided_at: `${MONTH}-09T07:00:00.000Z`,
  decision_reason: "Checked availability",
  legs: [{ ...proposedChange.legs[0]!, id: "leg-2", cover_entry_id: "entry-cover" }],
  decisions: [
    ...proposedChange.decisions,
    {
      id: "decision-2",
      from_status: "proposed",
      to_status: "approved",
      decided_by: "user-admin",
      decided_at: `${MONTH}-09T07:00:00.000Z`,
      reason: "Checked availability",
    },
  ],
};

const detected: DetectedSwap = {
  change_ids: ["change-2", "change-3"],
  legs: [
    {
      staff_id: "amit-kumar",
      staff_name: "Amit Kumar",
      date: `${MONTH}-10`,
      duty: "E",
      covered_staff_id: "aarti-thakur",
      covered_staff_name: "Aarti Thakur",
    },
  ],
  summary: "Amit Kumar covered Aarti Thakur on one date and Aarti Thakur covered Amit Kumar on another.",
};

function authContext(role: "ADMIN" | "EMPLOYEE" = "ADMIN"): AuthContextValue {
  return {
    user: {
      id: "user-1",
      email: role === "ADMIN" ? "admin@mwo.local" : "employee@mwo.local",
      name: role === "ADMIN" ? "Admin" : "Employee",
      role,
      permissions: role === "ADMIN"
        ? ["cover:read", "cover:write", "cover:approve"]
        : [],
      staff_id: role === "ADMIN" ? null : "aarti-thakur",
    },
    status: "authenticated",
    canWriteRoster: role === "ADMIN",
    canWriteLeave: role === "ADMIN",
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

function renderWorkspace(role: "ADMIN" | "EMPLOYEE" = "ADMIN") {
  authState.value = authContext(role);
  render(<CoverLedgerWorkspace />);
}

describe("CoverLedgerWorkspace", () => {
  beforeEach(() => {
    rosterApi.fetchMonthlyRoster.mockResolvedValue(roster);
    leaveApi.fetchStaff.mockResolvedValue([
      { id: "aarti-thakur", name: "Aarti Thakur", designation: "Meteorologist-A", groupName: "Meteorologist", active: true },
      { id: "amit-kumar", name: "Amit Kumar", designation: "Meteorologist-A", groupName: "Meteorologist", active: true },
    ]);
    ledgerApi.fetchDutyChanges.mockResolvedValue({
      changes: [proposedChange, approvedChange],
      detected_swaps: [detected],
    });
    ledgerApi.proposeDutyChange.mockResolvedValue({
      ...proposedChange,
      id: "change-new",
    });
    ledgerApi.approveDutyChange.mockResolvedValue(approvedChange);
    ledgerApi.rejectDutyChange.mockResolvedValue({
      ...proposedChange,
      status: "rejected",
    });
    ledgerApi.cancelDutyChange.mockResolvedValue({
      ...approvedChange,
      status: "cancelled",
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps the ledger restricted to administrators", () => {
    renderWorkspace("EMPLOYEE");

    expect(screen.getByRole("heading", { name: "Administrators only" })).toBeTruthy();
    expect(ledgerApi.fetchDutyChanges).not.toHaveBeenCalled();
    expect(rosterApi.fetchMonthlyRoster).not.toHaveBeenCalled();
  });

  it("shows ledger records, decision history and detected swap patterns", async () => {
    renderWorkspace();

    await screen.findByText("Record change-1");
    expect(screen.getAllByText("Aarti is on approved leave").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Checked availability").length).toBeGreaterThan(0);
    expect(screen.getByText(detected.summary)).toBeTruthy();
    expect(ledgerApi.fetchDutyChanges).toHaveBeenCalledWith(
      { month: MONTH, status: undefined, detectSwaps: true },
      expect.anything(),
    );
  });

  it("proposes a cover change for the selected duty and covering staff", async () => {
    const user = userEvent.setup();
    renderWorkspace();

    await screen.findByText("Record change-1");
    await user.selectOptions(
      screen.getByLabelText("Duty to cover"),
      "entry-aarti",
    );
    await user.selectOptions(
      screen.getByLabelText("Covering staff"),
      "amit-kumar",
    );
    await user.type(screen.getByLabelText("Reason"), "Approved leave");
    await user.click(screen.getByRole("button", { name: "Propose change" }));

    await waitFor(() => {
      expect(ledgerApi.proposeDutyChange).toHaveBeenCalledWith({
        kind: "cover",
        reason: "Approved leave",
        legs: [{
          vacated_entry_id: "entry-aarti",
          covering_staff_id: "amit-kumar",
        }],
      });
    });
    await screen.findByText(/Proposed cover change change-new/);
  });

  it("proposes a reciprocal swap with derived covering staff", async () => {
    const user = userEvent.setup();
    renderWorkspace();

    await screen.findByText("Record change-1");
    await user.selectOptions(screen.getByLabelText("Change type"), "swap");
    await user.selectOptions(screen.getByLabelText("First duty"), "entry-aarti");
    await user.selectOptions(screen.getByLabelText("Second duty"), "entry-amit");
    await user.type(screen.getByLabelText("Reason"), "Night duties exchanged");
    expect(screen.getByText(/Amit Kumar will cover Aarti Thakur/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Propose change" }));

    await waitFor(() => {
      expect(ledgerApi.proposeDutyChange).toHaveBeenCalledWith({
        kind: "swap",
        reason: "Night duties exchanged",
        legs: [
          { vacated_entry_id: "entry-aarti", covering_staff_id: "amit-kumar" },
          { vacated_entry_id: "entry-amit", covering_staff_id: "aarti-thakur" },
        ],
      });
    });
  });

  it("approves a proposed change with a decision reason", async () => {
    const user = userEvent.setup();
    renderWorkspace();

    await screen.findByText("Record change-1");
    const proposedCard = screen.getByText("Record change-1")
      .closest("article") as HTMLElement;
    await user.type(
      within(proposedCard).getByLabelText("Decision reason (optional)"),
      "Checked availability",
    );
    await user.click(within(proposedCard).getByRole("button", { name: "Approve" }));

    await waitFor(() => {
      expect(ledgerApi.approveDutyChange).toHaveBeenCalledWith(
        "change-1",
        "Checked availability",
      );
    });
  });

  it("cancels an approved change and keeps it in the ledger", async () => {
    const user = userEvent.setup();
    renderWorkspace();

    await screen.findByText("Record change-2");
    const approvedCard = screen.getByText("Record change-2")
      .closest("article") as HTMLElement;
    await user.click(within(approvedCard).getByRole("button", { name: "Cancel change" }));

    await waitFor(() => {
      expect(ledgerApi.cancelDutyChange).toHaveBeenCalledWith("change-2", undefined);
    });
    await screen.findByText(/is now cancelled/);
  });
});
