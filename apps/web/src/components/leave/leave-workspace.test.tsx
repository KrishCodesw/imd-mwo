// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/provider";
import { RosterApiError } from "@/lib/api/request";
import { currentMonthKey } from "@/lib/leave/calendar";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";

const authState = vi.hoisted(() => ({
  value: null as unknown as AuthContextValue,
}));

const leaveApi = vi.hoisted(() => ({
  fetchLeaveTypes: vi.fn(),
  fetchLeaveForMonth: vi.fn(),
  approveLeaveRequest: vi.fn(),
  rejectLeaveRequest: vi.fn(),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => authState.value,
}));

vi.mock("@/lib/leave/api", () => ({
  fetchLeaveTypes: leaveApi.fetchLeaveTypes,
  fetchLeaveForMonth: leaveApi.fetchLeaveForMonth,
  approveLeaveRequest: leaveApi.approveLeaveRequest,
  rejectLeaveRequest: leaveApi.rejectLeaveRequest,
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

import { LeaveWorkspace } from "@/components/leave/leave-workspace";

const MONTH = currentMonthKey();
const DATE = `${MONTH}-14`;

const TYPES: LeaveType[] = [
  { code: "Casual Leave", label: "Casual Leave", isSample: true, active: true },
  { code: "Earned Leave", label: "Earned Leave", isSample: true, active: true },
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
    decisions: [
      {
        id: "decision-1",
        from_status: "draft",
        to_status: "pending",
        decided_by: "user-1",
        decided_at: `${DATE}T09:05:00.000Z`,
        reason: "Submitted by staff member.",
      },
    ],
    ...overrides,
  };
}

const pending = leave({ id: "pending-1" });
const approved = leave({
  id: "approved-1",
  staff_id: "meera-rao",
  staff_name: "Meera Rao",
  type: "Earned Leave",
  status: "approved",
  vacated_duty: "M",
  decided_at: `${DATE}T10:00:00.000Z`,
});

function authValue(canApprove: boolean): AuthContextValue {
  return {
    user: {
      id: "user-1",
      email: canApprove ? "admin@mwo.local" : "employee@mwo.local",
      name: canApprove ? "Admin User" : "Aarti Thakur",
      role: canApprove ? "ADMIN" : "EMPLOYEE",
      permissions: canApprove
        ? ["leave:read", "leave:write", "leave:approve"]
        : ["leave:read", "leave:write"],
      staff_id: canApprove ? null : "aarti-thakur",
    },
    status: "authenticated",
    canWriteRoster: canApprove,
    canWriteLeave: true,
    canApproveLeave: canApprove,
    canWriteAttendance: canApprove,
    canReadCover: canApprove,
    canWriteCover: canApprove,
    canApproveCover: canApprove,
    login: vi.fn(),
    logout: vi.fn(),
    logoutEverywhere: vi.fn(),
  };
}

async function renderWorkspace(canApprove = true) {
  authState.value = authValue(canApprove);
  render(<LeaveWorkspace />);
  await screen.findByText("Aarti Thakur · Casual Leave");
}

describe("LeaveWorkspace", () => {
  beforeEach(() => {
    leaveApi.fetchLeaveTypes.mockResolvedValue(TYPES);
    leaveApi.fetchLeaveForMonth.mockResolvedValue([pending, approved]);
    leaveApi.approveLeaveRequest.mockResolvedValue({ ...pending, status: "approved" });
    leaveApi.rejectLeaveRequest.mockResolvedValue({ ...pending, status: "rejected" });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the month calendar and opens a detail drawer", async () => {
    const user = userEvent.setup();
    await renderWorkspace(true);

    await user.click(
      screen.getByRole("button", {
        name: /Aarti Thakur, Casual Leave, Pending/,
      }),
    );

    expect(screen.getByText("Leave request details")).toBeTruthy();
    expect(screen.getByText("Family function.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
  });

  it("approves a pending request and updates the detail", async () => {
    const user = userEvent.setup();
    leaveApi.fetchLeaveForMonth
      .mockResolvedValueOnce([pending, approved])
      .mockResolvedValueOnce([
        { ...pending, status: "approved", decided_at: `${DATE}T10:00:00.000Z` },
        approved,
      ]);

    await renderWorkspace(true);
    await user.click(
      screen.getByRole("button", {
        name: /Aarti Thakur, Casual Leave, Pending/,
      }),
    );
    await user.click(screen.getByRole("button", { name: "Approve" }));

    await waitFor(() => {
      expect(leaveApi.approveLeaveRequest).toHaveBeenCalledWith("pending-1");
    });
    await screen.findByText("Only pending requests can be approved or rejected.");
  });

  it("filters the calendar by status", async () => {
    const user = userEvent.setup();
    await renderWorkspace(true);

    await user.selectOptions(screen.getByLabelText("Status"), "rejected");

    expect(await screen.findByText("No matching requests")).toBeTruthy();
  });

  it("does not offer approval controls to an employee", async () => {
    const user = userEvent.setup();
    await renderWorkspace(false);

    await user.click(
      screen.getByRole("button", {
        name: /Aarti Thakur, Casual Leave, Pending/,
      }),
    );

    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  });

  it("keeps unsubmitted drafts out of the shared calendar", async () => {
    leaveApi.fetchLeaveForMonth.mockResolvedValue([
      leave({ id: "draft-1", status: "draft" }),
    ]);
    authState.value = authValue(true);

    render(<LeaveWorkspace />);

    expect(await screen.findByText("No leave requests")).toBeTruthy();
    expect(screen.queryByText("Aarti Thakur · Casual Leave")).toBeNull();
  });

  it("switches between week and day views", async () => {
    const user = userEvent.setup();
    await renderWorkspace(true);

    await user.click(screen.getByRole("button", { name: "Week" }));
    expect(
      screen.getByRole("button", { name: "Week" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getAllByText(/No approved or pending leave/).length,
    ).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Day" }));
    expect(
      screen.getByRole("button", { name: "Day" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByText(/No approved or pending leave/)).toBeNull();
  });

  it.each([
    {
      label: "403",
      status: 403,
      code: "FORBIDDEN",
      message: "You do not have permission to perform this action.",
    },
    {
      label: "500",
      status: 500,
      code: "P2021",
      message: "The leave data could not be loaded.",
    },
  ])(
    "keeps the calendar grid and controls on a $label response",
    async ({ status, code, message }) => {
      leaveApi.fetchLeaveForMonth.mockReset();
      leaveApi.fetchLeaveForMonth.mockRejectedValueOnce(
        new RosterApiError(message, { status, code }),
      );
      authState.value = authValue(true);

      render(<LeaveWorkspace />);

      expect(await screen.findByText(message)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Today" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Month" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
      expect(screen.getByRole("table")).toBeTruthy();
      expect(screen.queryByText("Aarti Thakur · Casual Leave")).toBeNull();
    },
  );

  it("retries the failed leave request and renders returned records", async () => {
    const user = userEvent.setup();
    leaveApi.fetchLeaveForMonth.mockReset();
    leaveApi.fetchLeaveForMonth
      .mockRejectedValueOnce(
        new RosterApiError("You do not have permission to perform this action.", {
          status: 403,
          code: "FORBIDDEN",
        }),
      )
      .mockResolvedValueOnce([pending]);
    authState.value = authValue(true);

    render(<LeaveWorkspace />);

    await screen.findByText("You do not have permission to perform this action.");
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Aarti Thakur · Casual Leave")).toBeTruthy();
    expect(leaveApi.fetchLeaveForMonth).toHaveBeenCalledTimes(2);
  });

  it("warns when leave types fail without removing the calendar", async () => {
    leaveApi.fetchLeaveTypes.mockRejectedValueOnce(
      new RosterApiError("Leave type lookup failed.", { status: 500 }),
    );
    authState.value = authValue(true);

    render(<LeaveWorkspace />);

    expect(
      await screen.findByText(/Leave type names could not be loaded/),
    ).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry types" })).toBeTruthy();
  });
});
