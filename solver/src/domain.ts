/**
 * Vocabulary shared by the draft contracts, the seed files and the solver.
 *
 * Every value here is either read from the sample duty arrangement sheets or
 * recorded as an assumption in `docs/assumptions.md`. None of it is a confirmed
 * MWO rule. Changing this list is a contract change and needs approval from
 * Tracks A, B and C.
 */

export const DESIGNATIONS = [
  "Meteorologist-A",
  "Meteorologist-B",
  "Scientific Assistant",
  "MTS",
] as const;

export const GROUPS = ["Meteorologist", "Support"] as const;

/** Duty codes seen on the sheets. `-` and OFF are rest codes, not duties. */
export const DUTY_CODES = ["M", "E", "N", "MJ", "EJ", "D1", "-", "OFF"] as const;

/** Leave types seen on the sheets. Question 8 in `docs/rules.md` is still open. */
export const LEAVE_TYPES = [
  "Casual Leave",
  "Earned Leave",
  "Paternity Leave",
  "Restricted Holiday",
  "Compensatory Leave",
] as const;

/** MWO shifts used by the proof of concept. Juhu codes are out of scope. */
export const MWO_SHIFTS = ["M", "E", "N"] as const;

export type Designation = (typeof DESIGNATIONS)[number];
export type Group = (typeof GROUPS)[number];
export type DutyCode = (typeof DUTY_CODES)[number];
export type LeaveType = (typeof LEAVE_TYPES)[number];
export type MwoShift = (typeof MWO_SHIFTS)[number];
