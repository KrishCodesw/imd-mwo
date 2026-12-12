/**
 * Roster validation rules for Issue #6.
 *
 * The four rules are treated as confirmed-for-now operational rules and are
 * enabled by default. Each rule is configurable so it can be changed or disabled
 * if MWO proposes changes later. No values are hard-coded: thresholds come from
 * the ValidationConfig passed to validateRoster.
 *
 * Rules that need configuration but have none return NOT_EVALUATED or
 * STAFFING_RULE_NOT_CONFIGURED instead of failing, per CORE-006, STAFFING-005
 * and REST-004 in docs/rules.md.
 */

import {
  type DesignationEligibilityConfig,
  type DuplicateDutyConfig,
  type MinStaffingConfig,
  type RestPeriodConfig,
  type ValidationConfig,
  defaultValidationConfig,
  type ValidationResult,
  validationResultSchema,
} from "./validation-contract.js";

/** A roster entry as seen by validation. Location is optional for rule checks
 *  that do not need it. */
export interface RosterEntry {
  staff_id: string;
  date: string;
  duty: string;
  location?: string;
}

/** A staff member as known to validation. */
export interface StaffMember {
  id: string;
  name: string;
  designation: string;
  group: string;
}

const RULE_IDS = {
  DUPLICATE_DUTY: "DUPLICATE_DUTY",
  MIN_STAFFING: "MIN_STAFFING",
  REST_PERIOD: "REST_PERIOD",
  DESIGNATION_ELIGIBILITY: "DESIGNATION_ELIGIBILITY",
} as const;

function nowIso(): string {
  return new Date().toISOString();
}

function makeResult({
  ruleId,
  rule,
  severity,
  staff_id,
  date,
  duty,
  location,
  message,
}: {
  ruleId: string;
  rule: string;
  severity: ValidationResult["severity"];
  staff_id: string;
  date: string;
  duty?: string;
  location?: string;
  message: string;
}): ValidationResult {
  const result = {
    rule_id: ruleId,
    rule,
    severity,
    staff_id,
    date,
    ...(duty ? { duty } : {}),
    ...(location ? { location } : {}),
    message,
    evaluated_at: nowIso(),
  };
  return validationResultSchema.parse(result);
}

/**
 * Rule 1: Duplicate duty.
 *
 * A staff member must not have more than one duty on the same date and location.
 * Flags every entry beyond the first for a given staff member on a date+location.
 */
export function checkDuplicateDuty(
  entries: RosterEntry[],
  config: DuplicateDutyConfig = defaultValidationConfig.duplicateDuty ?? {},
): ValidationResult[] {
  if (config.enabled === false) {
    return [];
  }

  const results: ValidationResult[] = [];
  const seen = new Map<string, RosterEntry>();

  for (const entry of entries) {
    const key = `${entry.staff_id}|${entry.date}|${entry.location ?? ""}`;
    const first = seen.get(key);
    if (first) {
      results.push(
        makeResult({
          ruleId: RULE_IDS.DUPLICATE_DUTY,
          rule: "One duty per staff member per date and location",
          severity: "FAIL",
          staff_id: entry.staff_id,
          date: entry.date,
          duty: entry.duty,
          location: entry.location,
          message: `Staff member ${entry.staff_id} already has duty "${first.duty}" on ${entry.date} at ${entry.location ?? "unknown location"}; a second duty "${entry.duty}" was submitted for the same date and location.`,
        }),
      );
    } else {
      seen.set(key, entry);
    }
  }

  return results;
}

/**
 * Rule 2: Minimum staffing.
 *
 * For each date + shift + group, counts eligible staff assigned and compares to
 * the configured minimum. If below the minimum, flags a FAIL. If no staffing
 * config exists for a shift+group, returns STAFFING_RULE_NOT_CONFIGURED.
 */
export function checkMinStaffing(
  entries: RosterEntry[],
  staff: StaffMember[],
  config: MinStaffingConfig = {},
): ValidationResult[] {
  const results: ValidationResult[] = [];

  // Build staff lookup by id.
  const staffById = new Map(staff.map((person) => [person.id, person]));

  // Group entries by date + duty + location + group.
  const groups = new Map<string, RosterEntry[]>();
  for (const entry of entries) {
    const person = staffById.get(entry.staff_id);
    const group = person ? person.group : "";
    const key = `${entry.date}|${entry.duty}|${entry.location ?? ""}|${group}`;
    const existing = groups.get(key) ?? [];
    existing.push(entry);
    groups.set(key, existing);
  }

  for (const [key, groupEntries] of groups) {
    const parts = key.split("|");
    const duty = parts[1]!;
    const group = parts[3]!;
    const shiftConfig = config[duty];

    if (!shiftConfig) {
      for (const entry of groupEntries) {
        results.push(
          makeResult({
            ruleId: RULE_IDS.MIN_STAFFING,
            rule: "Minimum staffing by shift and group",
            severity: "STAFFING_RULE_NOT_CONFIGURED",
            staff_id: entry.staff_id,
            date: entry.date,
            duty: entry.duty,
            location: entry.location,
            message: `No minimum staffing configured for duty "${entry.duty}" group "${group}" on ${entry.date}; staffing cannot be validated.`,
          }),
        );
      }
      continue;
    }

    const minimum = shiftConfig[group];
    if (minimum === undefined) {
      for (const entry of groupEntries) {
        results.push(
          makeResult({
            ruleId: RULE_IDS.MIN_STAFFING,
            rule: "Minimum staffing by shift and group",
            severity: "STAFFING_RULE_NOT_CONFIGURED",
            staff_id: entry.staff_id,
            date: entry.date,
            duty: entry.duty,
            location: entry.location,
            message: `No minimum staffing configured for duty "${entry.duty}" group "${group}" on ${entry.date}; staffing cannot be validated.`,
          }),
        );
      }
      continue;
    }

    const assigned = groupEntries.length;
    if (assigned < minimum) {
      for (const entry of groupEntries) {
        results.push(
          makeResult({
            ruleId: RULE_IDS.MIN_STAFFING,
            rule: "Minimum staffing by shift and group",
            severity: "FAIL",
            staff_id: entry.staff_id,
            date: entry.date,
            duty: entry.duty,
            location: entry.location,
            message: `Minimum staffing not met for duty "${entry.duty}" group "${group}" on ${entry.date}: ${assigned} assigned, ${minimum} required.`,
          }),
        );
      }
    }
  }

  return results;
}

/**
 * Rule 3: Rest period.
 *
 * For each staff member, sorts their duties by date and checks that the rest
 * interval between consecutive duties meets the configured minimum hours. If no
 * duty times are available, returns NOT_EVALUATED. If the rest rule is disabled,
 * returns no results.
 */
export function checkRestPeriod(
  entries: RosterEntry[],
  config: RestPeriodConfig = defaultValidationConfig.restPeriod ?? {},
): ValidationResult[] {
  if (config.enabled === false) {
    return [];
  }

  const minHours = config.minHours;
  if (minHours === undefined) {
    // No rest interval configured: cannot evaluate.
    const results: ValidationResult[] = [];
    const staffDates = new Map<string, Set<string>>();
    for (const entry of entries) {
      const dates = staffDates.get(entry.staff_id) ?? new Set();
      dates.add(entry.date);
      staffDates.set(entry.staff_id, dates);
    }
    for (const [staff_id, dates] of staffDates) {
      for (const date of dates) {
        results.push(
          makeResult({
            ruleId: RULE_IDS.REST_PERIOD,
            rule: "Minimum rest period between consecutive duties",
            severity: "NOT_EVALUATED",
            staff_id,
            date,
            message: `No minimum rest interval configured; rest period cannot be evaluated for ${staff_id} on ${date}.`,
          }),
        );
      }
    }
    return results;
  }

  const results: ValidationResult[] = [];

  // Group entries by staff member, sorted by date.
  const byStaff = new Map<string, RosterEntry[]>();
  for (const entry of entries) {
    const list = byStaff.get(entry.staff_id) ?? [];
    list.push(entry);
    byStaff.set(entry.staff_id, list);
  }

  for (const [staff_id, staffEntries] of byStaff) {
    staffEntries.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < staffEntries.length; i += 1) {
      const prev = staffEntries[i - 1];
      const curr = staffEntries[i];
      if (!prev || !curr) continue;
      if (prev.date === curr.date) {
        // Same day: this is a duplicate duty, handled by DUPLICATE_DUTY rule.
        continue;
      }
      const prevDate = new Date(prev.date + "T00:00:00.000Z");
      const currDate = new Date(curr.date + "T00:00:00.000Z");
      const hoursBetween = (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60);
      if (hoursBetween < minHours) {
        results.push(
          makeResult({
            ruleId: RULE_IDS.REST_PERIOD,
            rule: "Minimum rest period between consecutive duties",
            severity: "FAIL",
            staff_id,
            date: curr.date,
            duty: curr.duty,
            location: curr.location,
            message: `Rest period violated for ${staff_id}: duty "${prev.duty}" on ${prev.date} followed by duty "${curr.duty}" on ${curr.date} with only ${hoursBetween.toFixed(1)} hours between them; ${minHours} hours required.`,
          }),
        );
      }
    }
  }

  return results;
}

/**
 * Rule 4: Designation eligibility.
 *
 * For each entry, checks that the staff member's designation is eligible for the
 * duty and location. If no eligibility matrix is configured, returns
 * NEEDS_ADMIN_REVIEW.
 */
export function checkDesignationEligibility(
  entries: RosterEntry[],
  staff: StaffMember[],
  config: DesignationEligibilityConfig = {},
): ValidationResult[] {
  const results: ValidationResult[] = [];
  const staffById = new Map(staff.map((person) => [person.id, person]));

  for (const entry of entries) {
    const person = staffById.get(entry.staff_id);
    if (!person) {
      results.push(
        makeResult({
          ruleId: RULE_IDS.DESIGNATION_ELIGIBILITY,
          rule: "Designation eligibility for duty and location",
          severity: "NEEDS_ADMIN_REVIEW",
          staff_id: entry.staff_id,
          date: entry.date,
          duty: entry.duty,
          location: entry.location,
          message: `Staff member ${entry.staff_id} is not in the staff register; eligibility cannot be determined for duty "${entry.duty}" on ${entry.date}.`,
        }),
      );
      continue;
    }

    const dutyEligibility = config[person.designation];
    if (!dutyEligibility) {
      results.push(
        makeResult({
          ruleId: RULE_IDS.DESIGNATION_ELIGIBILITY,
          rule: "Designation eligibility for duty and location",
          severity: "NEEDS_ADMIN_REVIEW",
          staff_id: entry.staff_id,
          date: entry.date,
          duty: entry.duty,
          location: entry.location,
          message: `No eligibility configured for designation "${person.designation}"; eligibility cannot be determined for duty "${entry.duty}" on ${entry.date}.`,
        }),
      );
      continue;
    }

    const allowedLocations = dutyEligibility[entry.duty];
    if (!allowedLocations) {
      results.push(
        makeResult({
          ruleId: RULE_IDS.DESIGNATION_ELIGIBILITY,
          rule: "Designation eligibility for duty and location",
          severity: "NEEDS_ADMIN_REVIEW",
          staff_id: entry.staff_id,
          date: entry.date,
          duty: entry.duty,
          location: entry.location,
          message: `No eligibility configured for designation "${person.designation}" on duty "${entry.duty}"; eligibility cannot be determined on ${entry.date}.`,
        }),
      );
      continue;
    }

    const entryLocation = entry.location ?? "";
    if (!allowedLocations.includes(entryLocation)) {
      results.push(
        makeResult({
          ruleId: RULE_IDS.DESIGNATION_ELIGIBILITY,
          rule: "Designation eligibility for duty and location",
          severity: "FAIL",
          staff_id: entry.staff_id,
          date: entry.date,
          duty: entry.duty,
          location: entry.location,
          message: `Designation "${person.designation}" is not eligible for duty "${entry.duty}" at ${entry.location ?? "unknown location"} on ${entry.date}. Allowed: ${allowedLocations.join(", ") || "none"}.`,
        }),
      );
    }
  }

  return results;
}

/**
 * Orchestrator: runs all enabled validation rules and returns a flat list of
 * results. Results identify the affected staff member, date, shift/duty, and
 * rule, per Issue #6 acceptance criteria.
 */
export function validateRoster(
  entries: RosterEntry[],
  staff: StaffMember[],
  config: ValidationConfig = defaultValidationConfig,
): ValidationResult[] {
  const results: ValidationResult[] = [];

  results.push(...checkDuplicateDuty(entries, config.duplicateDuty));
  results.push(...checkMinStaffing(entries, staff, config.minStaffing ?? {}));
  results.push(...checkRestPeriod(entries, config.restPeriod));
  results.push(
    ...checkDesignationEligibility(entries, staff, config.designationEligibility ?? {}),
  );

  return results;
}

export { RULE_IDS };
