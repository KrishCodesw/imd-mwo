// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/provider";
import { RosterApiError } from "@/lib/api/request";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";

const authState = vi.hoisted(() => ({
  value: null as unknown as AuthContextValue,
}));

const leaveApi = vi.hoisted(() => ({
  fetchLeaveTypes: vi.fn(),
  fetchLeaveRequests: vi.fn(),
  fetchLeaveBalance: vi.fn().mockResolvedValue({ balances: [] }),
  createLeaveRequest: vi.fn(),
  submitLeaveRequest: vi.fn(),
  cancelLeaveRequest: vi.fn(),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => authState.value,
}));

vi.mock("@/lib/leave/api", () => ({
  fetchLeaveTypes: leaveApi.fetchLeaveTypes,
  fetchLeaveRequests: leaveApi.fetchLeaveRequests,
  fetchLeaveBalance: leaveApi.fetchLeaveBalance,
  createLeaveRequest: leaveApi.createLeaveRequest,
  submitLeaveRequest: leaveApi.submitLeaveRequest,
  cancelLeaveRequest: leaveApi.cancelLeaveRequest,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { LeaveRequestsWorkspace } from "@/components/leave/leave-requests-workspace";

const DATE = "2026-12-14";

const TYPES: LeaveType[] = [
  { code: "Casual Leave", label: "Casual Leave", isSample: true, active: true },
];

function leave(overrides: Partial<LeaveRequest>): LeaveRequest {
  return {
    id: "leave-1",
    staff_id: "aarti-thakur",
    staff_name: "Aarti Thakur",
    date: DATE,
    end_date: null,
    type: "Casual Leave",
    status: "pending",
    vacated_duty: null,
    vacated_entry_id: null,
    approved_by: null,
    decided_at: null,
    decided_by: null,
    decision_reason: null,
    applied_at: `${DATE}T09:00:00.000Z`,
    applied_by: "user-1",
    remarks: "Family function.",
    source: null,
    decisions: [],
    ...overrides,
  };
}

function authContext(
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
  return {
    user: {
      id: "user-1",
      email: "employee@mwo.local",
      name: "Employee",
      role: "EMPLOYEE",
      permissions: [],
      staff_id: "aarti-thakur",
    },
    status: "authenticated",
    canWriteRoster: false,
    canWriteLeave: false,
    canApproveLeave: false,
    canWriteAttendance: false,
    canReadCover: false,
    canWriteCover: false,
    canApproveCover: false,
    login: vi.fn(),
    logout: vi.fn(),
    logoutEverywhere: vi.fn(),
    ...overrides,
  };
}

function renderWorkspace() {
  render(<LeaveRequestsWorkspace />);
}

describe("LeaveRequestsWorkspace employee workflow", () => {
  beforeEach(() => {
    authState.value = authContext();
    leaveApi.fetchLeaveTypes.mockResolvedValue(TYPES);
    leaveApi.fetchLeaveRequests.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the full request form for an employee", async () => {
    renderWorkspace();

    expect(screen.getByLabelText(/Leave type/)).toBeTruthy();
    expect(screen.getByLabelText(/Start date/)).toBeTruthy();
    expect(screen.getByLabelText(/End date/)).toBeTruthy();
    expect(screen.getByLabelText(/Reason/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Submit leave request" }),
    ).toBeTruthy();

    // The leave type options load from the API.
    expect(
      await screen.findByRole("option", { name: "Casual Leave" }),
    ).toBeTruthy();
  });

  it("keeps the form available when leave types fail to load", async () => {
    leaveApi.fetchLeaveTypes.mockRejectedValueOnce(
      new RosterApiError("Leave types are unavailable.", { status: 500 }),
    );
    renderWorkspace();

    expect(
      await screen.findByText(/Unable to load the leave types/),
    ).toBeTruthy();
    expect(screen.getByLabelText(/Leave type/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Submit leave request" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("lists the account's own leave history", async () => {
    leaveApi.fetchLeaveRequests.mockResolvedValueOnce([
      leave({ id: "pending-1", remarks: "Family function." }),
    ]);
    renderWorkspace();

    expect(await screen.findByText("Family function.")).toBeTruthy();
    expect(screen.getByText("My leave history")).toBeTruthy();
    expect(leaveApi.fetchLeaveRequests).toHaveBeenCalledWith(
      { staffId: "aarti-thakur" },
      expect.any(AbortSignal),
    );
  });

  it("never renders admin approval or rejection controls", async () => {
    leaveApi.fetchLeaveRequests.mockResolvedValueOnce([leave({})]);
    renderWorkspace();

    await screen.findByText("Family function.");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  });

  it("cancels a pending request after confirmation", async () => {
    const user = userEvent.setup();
    const pending = leave({ id: "pending-1" });
    leaveApi.fetchLeaveRequests.mockResolvedValue([pending]);
    leaveApi.cancelLeaveRequest.mockResolvedValue(
      leave({ id: "pending-1", status: "cancelled" }),
    );
    renderWorkspace();

    await screen.findByText("Family function.");
    await user.click(screen.getByRole("button", { name: "Cancel request" }));
    await user.click(screen.getByRole("button", { name: "Confirm cancel" }));

    await waitFor(() => {
      expect(leaveApi.cancelLeaveRequest).toHaveBeenCalledWith("pending-1");
    });
  });

  it("shows a history error with retry", async () => {
    leaveApi.fetchLeaveRequests.mockRejectedValueOnce(
      new RosterApiError("You do not have permission.", {
        code: "FORBIDDEN",
        status: 403,
      }),
    );
    renderWorkspace();

    expect(
      await screen.findByText("You do not have permission."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("shows a loading state while the history loads", () => {
    leaveApi.fetchLeaveRequests.mockReturnValueOnce(new Promise(() => {}));
    renderWorkspace();

    expect(screen.getByText("Loading leave requests…")).toBeTruthy();
  });
});
