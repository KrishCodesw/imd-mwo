import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildCoverRemark,
  canTransitionDutyChange,
  detectReciprocalSwaps,
  validateDutyChangeLegs,
  type ApprovedCoverLeg,
} from "../src/duty-changes-rules.js";

const rules = { enabled: true, requireSameDuty: true, requireDifferentDates: true };

function cover(overrides: Partial<ApprovedCoverLeg> = {}): ApprovedCoverLeg {
  return {
    changeId: "change-1",
    legId: "leg-1",
    vacatedStaffId: "aarti",
    vacatedStaffName: "Aarti Thakur",
    coveringStaffId: "amit",
    coveringStaffName: "Amit Kumar",
    vacatedDate: "2026-10-30",
    vacatedDuty: "N",
    coveringDuty: "N",
    reason: "Cover",
    ...overrides,
  };
}

describe("duty change transitions", () => {
  it("allows propose decisions and cancelling an approved change", () => {
    expect(canTransitionDutyChange("PROPOSED", "APPROVED")).toBe(true);
    expect(canTransitionDutyChange("PROPOSED", "REJECTED")).toBe(true);
    expect(canTransitionDutyChange("PROPOSED", "CANCELLED")).toBe(true);
    expect(canTransitionDutyChange("APPROVED", "CANCELLED")).toBe(true);
  });

  it("rejects final states and approving an approved change", () => {
    expect(canTransitionDutyChange("APPROVED", "APPROVED")).toBe(false);
    expect(canTransitionDutyChange("REJECTED", "APPROVED")).toBe(false);
    expect(canTransitionDutyChange("CANCELLED", "APPROVED")).toBe(false);
  });
});

describe("duty change leg validation", () => {
  it("requires one leg for cover and cancellation", () => {
    expect(validateDutyChangeLegs("cover", [
      { vacatedStaffId: "aarti", coveringStaffId: "amit" },
    ])).toBeNull();
    expect(validateDutyChangeLegs("cover", [
      { vacatedStaffId: "aarti", coveringStaffId: "amit" },
      { vacatedStaffId: "amit", coveringStaffId: "aarti" },
    ])).toMatch(/exactly one leg/);
    expect(validateDutyChangeLegs("cancellation", [
      { vacatedStaffId: "aarti" },
    ])).toBeNull();
    expect(validateDutyChangeLegs("cancellation", [
      { vacatedStaffId: "aarti", coveringStaffId: "amit" },
    ])).toMatch(/must not name/);
  });

  it("requires reciprocal swap legs", () => {
    expect(validateDutyChangeLegs("swap", [
      { vacatedStaffId: "aarti", coveringStaffId: "amit" },
      { vacatedStaffId: "amit", coveringStaffId: "aarti" },
    ])).toBeNull();
    expect(validateDutyChangeLegs("swap", [
      { vacatedStaffId: "aarti", coveringStaffId: "amit" },
      { vacatedStaffId: "amit", coveringStaffId: "sunil" },
    ])).toMatch(/reciprocal/);
  });
});

describe("cover remark", () => {
  it("builds the sample link and appends the reason", () => {
    expect(buildCoverRemark({
      vacatedDuty: "N",
      vacatedDate: "2026-10-29",
      reason: "Approved leave",
    })).toBe("In place of N of 29-10-2026 — Approved leave");
  });

  it("omits the separator when there is no reason", () => {
    expect(buildCoverRemark({ vacatedDuty: "E", vacatedDate: "2026-10-30" }))
      .toBe("In place of E of 30-10-2026");
  });

  it("matches the cover remark wording in the sample duty arrangements", () => {
    const sample = JSON.parse(
      readFileSync(
        new URL("../../../seed/sample_duty_arrangements.json", import.meta.url),
        "utf8",
      ),
    ) as Array<{ kind: string; remark: string }>;
    const linkedCover = sample.find((row) =>
      row.kind === "cover" && /^In place of [A-Z0-9]+ of \d{2}-\d{2}-\d{4}$/.test(row.remark),
    );
    expect(linkedCover).toBeDefined();
    const match = /^In place of ([A-Z0-9]+) of (\d{2})-(\d{2})-(\d{4})$/.exec(linkedCover!.remark);
    expect(match).not.toBeNull();
    expect(buildCoverRemark({
      vacatedDuty: match![1]!,
      vacatedDate: `${match![4]}-${match![3]}-${match![2]}`,
    })).toBe(linkedCover!.remark);
  });
});

describe("reciprocal swap detection", () => {
  const first = cover({ changeId: "change-1", legId: "leg-1" });
  const reciprocal = cover({
    changeId: "change-2",
    legId: "leg-2",
    vacatedStaffId: "amit",
    vacatedStaffName: "Amit Kumar",
    coveringStaffId: "aarti",
    coveringStaffName: "Aarti Thakur",
    vacatedDate: "2026-10-31",
  });

  it("detects two reciprocal covers with the same duty on different dates", () => {
    const detected = detectReciprocalSwaps([first, reciprocal], rules);
    expect(detected).toHaveLength(1);
    expect(detected[0]!.change_ids).toEqual(["change-1", "change-2"]);
    expect(detected[0]!.summary).toContain("Amit Kumar covered Aarti Thakur");
  });

  it("ignores pairs that are not reciprocal", () => {
    expect(detectReciprocalSwaps([first], rules)).toEqual([]);
    expect(detectReciprocalSwaps([first, cover({ changeId: "change-3" })], rules)).toEqual([]);
  });

  it("honours the same-duty and different-date switches", () => {
    const differentDuty = cover({
      ...reciprocal,
      changeId: "change-2",
      vacatedDuty: "E",
      coveringDuty: "E",
    });
    expect(detectReciprocalSwaps([first, differentDuty], rules)).toEqual([]);
    expect(detectReciprocalSwaps([first, differentDuty], {
      ...rules,
      requireSameDuty: false,
    })).toHaveLength(1);

    const sameDate = cover({ ...reciprocal, vacatedDate: first.vacatedDate });
    expect(detectReciprocalSwaps([first, sameDate], rules)).toEqual([]);
    expect(detectReciprocalSwaps([first, sameDate], {
      ...rules,
      requireDifferentDates: false,
    })).toHaveLength(1);
  });

  it("can be disabled", () => {
    expect(detectReciprocalSwaps([first, reciprocal], { ...rules, enabled: false })).toEqual([]);
  });
});
