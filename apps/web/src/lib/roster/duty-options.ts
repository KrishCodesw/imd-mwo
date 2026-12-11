import { DUTY_CODES, type DutyCode } from "@/types/roster";

/**
 * Project-approved roster entry options for Issue #5.
 *
 * These are source codes. This list does not assign new meanings, shift times,
 * eligibility rules, or rest rules to any code.
 */
export const DUTY_OPTIONS: readonly { code: DutyCode; label: string }[] =
  DUTY_CODES.map((code) => ({ code, label: code }));

export function isDutyCode(value: string): value is DutyCode {
  return DUTY_CODES.some((code) => code === value);
}
