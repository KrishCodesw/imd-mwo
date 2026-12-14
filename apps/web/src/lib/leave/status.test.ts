import { describe, expect, it } from "vitest";
import {
  LEAVE_STATUS_FILTER_OPTIONS,
  isPendingLeave,
  leaveStatusIcon,
  leaveStatusLabel,
  leaveStatusTone,
  leaveTypeLabel,
} from "./status";

describe("leave status presentation", () => {
  it("labels every status", () => {
    expect(leaveStatusLabel("draft")).toBe("Draft");
    expect(leaveStatusLabel("pending")).toBe("Pending");
    expect(leaveStatusLabel("approved")).toBe("Approved");
    expect(leaveStatusLabel("rejected")).toBe("Rejected");
    expect(leaveStatusLabel("cancelled")).toBe("Cancelled");
  });

  it("maps statuses to stable tones", () => {
    expect(leaveStatusTone("pending")).toBe("pending");
    expect(leaveStatusTone("approved")).toBe("approved");
    expect(leaveStatusTone("rejected")).toBe("rejected");
    expect(leaveStatusTone("cancelled")).toBe("cancelled");
    expect(leaveStatusTone("draft")).toBe("draft");
  });

  it("always pairs a status with an icon", () => {
    expect(leaveStatusIcon("pending")).not.toBe("");
    expect(leaveStatusIcon("approved")).not.toBe("");
    expect(leaveStatusIcon("rejected")).not.toBe("");
  });

  it("only treats pending requests as approvable", () => {
    expect(isPendingLeave("pending")).toBe(true);
    expect(isPendingLeave("approved")).toBe(false);
    expect(isPendingLeave("draft")).toBe(false);
  });

  it("offers a filter for every calendar status", () => {
    expect(LEAVE_STATUS_FILTER_OPTIONS.map((option) => option.value)).toEqual([
      "all",
      "pending",
      "approved",
      "rejected",
      "cancelled",
    ]);
  });
});

describe("leave type labels", () => {
  it("uses the API label when available", () => {
    expect(
      leaveTypeLabel("Casual Leave", [
        { code: "Casual Leave", label: "Casual Leave" },
      ]),
    ).toBe("Casual Leave");
  });

  it("falls back to the code when the type list is unavailable", () => {
    expect(leaveTypeLabel("Casual Leave", [])).toBe("Casual Leave");
  });
});
