import { z } from "zod";

import { isoDateSchema } from "./contracts.js";

/**
 * Runtime schemas for the roster validation contract in `docs/contracts/validation.schema.json`.
 *
 * These Zod schemas mirror the published JSON Schema so the runtime types and the
 * published schema cannot drift apart silently. `tests/contracts.test.ts` checks
 * that both accept the same examples.
 */

export const validationResultSchema = z
  .object({
    rule_id: z.string().min(1),
    rule: z.string().min(1),
    severity: z.enum([
      "PASS",
      "FAIL",
      "NOT_EVALUATED",
      "NEEDS_ADMIN_REVIEW",
      "STAFFING_RULE_NOT_CONFIGURED",
    ]),
    staff_id: z.string().min(1),
    date: isoDateSchema,
    duty: z.string().min(1).optional(),
    location: z.enum(["MWO", "Juhu"]).optional(),
    message: z.string().min(1),
    evaluated_at: z.string().datetime({ offset: true }),
  })
  .strict();

export const validationResultsSchema = z.array(validationResultSchema);

export type ValidationResult = z.infer<typeof validationResultSchema>;
export type ValidationResults = z.infer<typeof validationResultsSchema>;

/**
 * Configuration for each validation rule. All rules are enabled by default and
 * configurable so they can be changed or disabled if MWO proposes changes.
 */
export interface DuplicateDutyConfig {
  enabled?: boolean;
}

export interface MinStaffingConfig {
  // shift -> group -> minimum headcount
  [shift: string]: Record<string, number>;
}

export interface RestPeriodConfig {
  enabled?: boolean;
  /** Minimum rest hours between the end of one duty and the start of the next. */
  minHours?: number;
}

export interface DesignationEligibilityConfig {
  // designation -> duty -> allowed locations
  [designation: string]: Record<string, string[]>;
}

export interface ValidationConfig {
  duplicateDuty?: DuplicateDutyConfig;
  minStaffing?: MinStaffingConfig;
  restPeriod?: RestPeriodConfig;
  designationEligibility?: DesignationEligibilityConfig;
}

/**
 * Default validation config: all rules enabled with no staffing, rest, or
 * eligibility thresholds configured. Rules that need configuration but have none
 * return NOT_EVALUATED or STAFFING_RULE_NOT_CONFIGURED instead of failing.
 */
export const defaultValidationConfig: ValidationConfig = {
  duplicateDuty: { enabled: true },
  restPeriod: { enabled: true },
};
