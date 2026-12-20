// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RosterApiError } from "@/lib/api/request";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";

const leaveApi = vi.hoisted(() => ({
  createLeaveRequest: vi.fn(),
  submitLeaveRequest: vi.fn(),
}));

vi.mock("@/lib/leave/api", () => ({
  createLeaveRequest: leaveApi.createLeaveRequest,
  submitLeaveRequest: leaveApi.submitLeaveRequest,
}));

import { LeaveRequestForm } from "@/components/leave/leave-request-form";

const TYPES: LeaveType[] = [
  { code: "Casual Leave", label: "Casual Leave", isSample: true, active: true },
];

function leave(overrides: Partial<LeaveRequest>): LeaveRequest {
  return {
    id: "leave-1",
    staff_id: "aarti-thakur",
    staff_name: "Aarti Thakur",
    date: "2026-12-14",
    end_date: null,
    type: "Casual Leave",
    status: "pending",
    vacated_duty: null,
    vacated_entry_id: null,
    approved_by: null,
    decided_at: null,
    decided_by: null,
    decision_reason: null,
    applied_at: "2026-12-01T09:00:00.000Z",
    applied_by: "user-1",
    remarks: "Family function.",
    source: null,
    decisions: [],
    ...overrides,
  };
}

function renderForm(onSaved = vi.fn()) {
  render(
    <LeaveRequestForm
      types={TYPES}
      staffId="aarti-thakur"
      onSaved={onSaved}
    />,
  );
  return onSaved;
}

describe("LeaveRequestForm", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("validates the type and reason before calling the API", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(
      screen.getByRole("button", { name: "Submit leave request" }),
    );

    expect(screen.getByText("Choose a leave type.")).toBeTruthy();
    expect(screen.getByText("A reason is required.")).toBeTruthy();
    expect(leaveApi.createLeaveRequest).not.toHaveBeenCalled();
  });

  it("creates and submits a single-date request", async () => {
    const user = userEvent.setup();
    const submitted = leave({ status: "pending" });
    leaveApi.createLeaveRequest.mockResolvedValue(leave({ status: "draft" }));
    leaveApi.submitLeaveRequest.mockResolvedValue(submitted);
    const onSaved = renderForm();

    await user.selectOptions(
      screen.getByLabelText(/Leave type/),
      "Casual Leave",
    );
    await user.type(screen.getByLabelText(/Reason/), "Family function.");
    await user.click(
      screen.getByRole("button", { name: "Submit leave request" }),
    );

    await waitFor(() => {
      expect(leaveApi.createLeaveRequest).toHaveBeenCalledWith({
        staff_id: "aarti-thakur",
        date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        type: "Casual Leave",
        remarks: "Family function.",
      });
    });
    expect(leaveApi.submitLeaveRequest).toHaveBeenCalledWith("leave-1");
    expect(onSaved).toHaveBeenCalledWith(submitted);
  });

  it("keeps the created draft and retries a failed submit", async () => {
    const user = userEvent.setup();
    const created = leave({ status: "draft" });
    const submitted = leave({ status: "pending" });
    leaveApi.createLeaveRequest.mockResolvedValue(created);
    leaveApi.submitLeaveRequest
      .mockRejectedValueOnce(
        new RosterApiError("Only draft leave requests can be submitted.", {
          code: "INVALID_TRANSITION",
          status: 400,
        }),
      )
      .mockResolvedValueOnce(submitted);
    const onSaved = renderForm();

    await user.selectOptions(
      screen.getByLabelText(/Leave type/),
      "Casual Leave",
    );
    await user.type(screen.getByLabelText(/Reason/), "Family function.");
    await user.click(
      screen.getByRole("button", { name: "Submit leave request" }),
    );

    expect(
      await screen.findByText(/saved as a draft but could not be submitted/),
    ).toBeTruthy();
    expect(onSaved).toHaveBeenCalledWith(created);

    await user.click(screen.getByRole("button", { name: "Retry submit" }));

    await waitFor(() => {
      expect(leaveApi.createLeaveRequest).toHaveBeenCalledTimes(1);
      expect(onSaved).toHaveBeenLastCalledWith(submitted);
    });
  });

  it("disables submission when the account has no staff record", () => {
    render(<LeaveRequestForm types={TYPES} staffId={null} onSaved={vi.fn()} />);

    expect(
      screen.getByText(/not linked to a staff record/),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Submit leave request" }),
    ).toHaveProperty("disabled", true);
  });
});
