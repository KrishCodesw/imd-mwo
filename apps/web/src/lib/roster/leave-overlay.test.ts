import { describe, expect, it } from "vitest";
import { buildLeaveOverlay, getApprovedLeaveFor } from "./leave-overlay";

const blocks = [
  {
    staff_id: "aarti-thakur",
    date: "2026-12-14",
    type: "Casual Leave",
    vacated_duty: "M",
  },
  {
    staff_id: "aarti-thakur",
    date: "2026-12-15",
    type: "Casual Leave",
    vacated_duty: null,
  },
  {
    staff_id: "meera-rao",
    date: "2026-12-14",
    type: "Earned Leave",
    vacated_duty: "E",
  },
];

describe("approved leave overlay", () => {
  it("indexes blocks by staff and date", () => {
    const overlay = buildLeaveOverlay(blocks);

    expect(getApprovedLeaveFor(overlay, "aarti-thakur", "2026-12-14")).toEqual(
      blocks[0],
    );
    expect(getApprovedLeaveFor(overlay, "meera-rao", "2026-12-14")).toEqual(
      blocks[2],
    );
  });

  it("returns null for staff or dates without approved leave", () => {
    const overlay = buildLeaveOverlay(blocks);

    expect(getApprovedLeaveFor(overlay, "aarti-thakur", "2026-12-16")).toBeNull();
    expect(getApprovedLeaveFor(overlay, "unknown", "2026-12-14")).toBeNull();
    expect(getApprovedLeaveFor(undefined, "aarti-thakur", "2026-12-14")).toBeNull();
  });

  it("keeps later blocks for the same staff and date", () => {
    const overlay = buildLeaveOverlay([
      blocks[0]!,
      { ...blocks[0]!, type: "Compensatory Leave" },
    ]);

    expect(
      getApprovedLeaveFor(overlay, "aarti-thakur", "2026-12-14")?.type,
    ).toBe("Compensatory Leave");
  });
});
