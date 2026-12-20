/**
 * Pure cover, swap and cancellation rules (Issue #10).
 *
 * These helpers hold no database access so the decision logic can be unit
 * tested. They are project safeguards, not MWO policy: unresolved questions
 * E1-E5 stay configurable and are recorded in docs/assumptions.md.
 */

export const DUTY_CHANGE_KINDS = ["cover", "swap", "cancellation"] as const;
export type DutyChangeKindValue = (typeof DUTY_CHANGE_KINDS)[number];

export const DUTY_CHANGE_STATUSES = ["PROPOSED", "APPROVED", "REJECTED", "CANCELLED"] as const;
export type DutyChangeStatusValue = (typeof DUTY_CHANGE_STATUSES)[number];

export type SwapDetectionRules = {
  enabled: boolean;
  requireSameDuty: boolean;
  requireDifferentDates: boolean;
};

export type ApprovedCoverLeg = {
  changeId: string;
  legId: string;
  vacatedStaffId: string;
  vacatedStaffName: string;
  coveringStaffId: string;
  coveringStaffName: string;
  vacatedDate: string;
  vacatedDuty: string;
  coveringDuty: string;
  reason: string;
};

export type DetectedSwap = {
  change_ids: [string, string];
  legs: Array<{
    staff_id: string;
    staff_name: string;
    date: string;
    duty: string;
    covered_staff_id: string;
    covered_staff_name: string;
  }>;
  summary: string;
};

export type DutyChangeLegShape = {
  vacatedStaffId: string;
  coveringStaffId?: string | null;
};

/** Allowed status transitions. History is never erased, only appended. */
export function canTransitionDutyChange(
  from: DutyChangeStatusValue,
  to: DutyChangeStatusValue,
): boolean {
  if (from === "PROPOSED") return to === "APPROVED" || to === "REJECTED" || to === "CANCELLED";
  if (from === "APPROVED") return to === "CANCELLED";
  return false;
}

/** The remark an approved cover row shows on the duty sheet. */
export function buildCoverRemark(input: {
  vacatedDuty: string;
  vacatedDate: string;
  reason?: string | null;
}): string {
  const [year, month, day] = input.vacatedDate.split("-");
  const dateLabel = year && month && day ? `${day}-${month}-${year}` : input.vacatedDate;
  const link = `In place of ${input.vacatedDuty} of ${dateLabel}`;
  const reason = input.reason?.trim();
  return reason ? `${link} — ${reason}` : link;
}

/**
 * Validate the leg count and reciprocity for a proposal.
 * Returns an error message, or null when the shape is valid.
 */
export function validateDutyChangeLegs(
  kind: DutyChangeKindValue,
  legs: DutyChangeLegShape[],
): string | null {
  if (kind === "swap") {
    if (legs.length !== 2) return "A swap proposal must contain exactly two legs.";
    const [first, second] = legs;
    if (!first || !second) return "A swap proposal must contain exactly two legs.";
    if (!first.coveringStaffId || !second.coveringStaffId) {
      return "Both swap legs must name a covering staff member.";
    }
    if (first.coveringStaffId === first.vacatedStaffId || second.coveringStaffId === second.vacatedStaffId) {
      return "A staff member cannot cover their own duty in a swap.";
    }
    if (
      first.vacatedStaffId !== second.coveringStaffId
      || second.vacatedStaffId !== first.coveringStaffId
    ) {
      return "Swap legs must be reciprocal: each staff member covers the other's duty.";
    }
    return null;
  }

  if (legs.length !== 1) {
    return kind === "cover"
      ? "A cover proposal must contain exactly one leg."
      : "A cancellation proposal must contain exactly one leg.";
  }
  const leg = legs[0]!;
  if (kind === "cover") {
    if (!leg.coveringStaffId) return "A cover proposal must name a covering staff member.";
    if (leg.coveringStaffId === leg.vacatedStaffId) {
      return "A staff member cannot cover their own duty.";
    }
  }
  if (kind === "cancellation" && leg.coveringStaffId) {
    return "A cancellation proposal must not name a covering staff member.";
  }
  return null;
}

/**
 * Detect reciprocal covers among approved cover legs: A covered B and B
 * covered A, optionally limited to the same duty and different dates.
 */
export function detectReciprocalSwaps(
  legs: ApprovedCoverLeg[],
  rules: SwapDetectionRules,
): DetectedSwap[] {
  if (!rules.enabled) return [];
  const found: DetectedSwap[] = [];

  for (let i = 0; i < legs.length; i += 1) {
    const left = legs[i]!;
    for (let j = i + 1; j < legs.length; j += 1) {
      const right = legs[j]!;
      if (left.changeId === right.changeId) continue;
      if (
        left.vacatedStaffId !== right.coveringStaffId
        || left.coveringStaffId !== right.vacatedStaffId
      ) {
        continue;
      }
      if (
        rules.requireSameDuty
        && (
          left.vacatedDuty !== right.vacatedDuty
          || left.coveringDuty !== right.coveringDuty
        )
      ) {
        continue;
      }
      if (rules.requireDifferentDates && left.vacatedDate === right.vacatedDate) {
        continue;
      }
      const changeIds: [string, string] = left.changeId < right.changeId
        ? [left.changeId, right.changeId]
        : [right.changeId, left.changeId];
      found.push({
        change_ids: changeIds,
        legs: [
          {
            staff_id: left.coveringStaffId,
            staff_name: left.coveringStaffName,
            date: left.vacatedDate,
            duty: left.coveringDuty,
            covered_staff_id: left.vacatedStaffId,
            covered_staff_name: left.vacatedStaffName,
          },
          {
            staff_id: right.coveringStaffId,
            staff_name: right.coveringStaffName,
            date: right.vacatedDate,
            duty: right.coveringDuty,
            covered_staff_id: right.vacatedStaffId,
            covered_staff_name: right.vacatedStaffName,
          },
        ],
        summary:
          `${left.coveringStaffName} covered ${left.vacatedStaffName} on ${left.vacatedDate}`
          + ` and ${right.coveringStaffName} covered ${right.vacatedStaffName} on ${right.vacatedDate}.`,
      });
    }
  }

  return found;
}
