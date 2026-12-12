import { describe, expect, it } from "vitest";

import {
  checkDesignationEligibility,
  checkDuplicateDuty,
  checkMinStaffing,
  checkRestPeriod,
  type RosterEntry,
  type StaffMember,
  validateRoster,
} from "../src/validation.js";
import { type ValidationResult } from "../src/validation-contract.js";

function entry(
  staff_id: string,
  date: string,
  duty: string,
  location?: string,
): RosterEntry {
  return { staff_id, date, duty, location };
}

function person(
  id: string,
  name: string,
  designation: string,
  group: string,
): StaffMember {
  return { id, name, designation, group };
}

const staff: StaffMember[] = [
  person("aarti-thakur", "Aarti Thakur", "Meteorologist-A", "Meteorologist"),
  person("amit-kumar", "Amit Kumar", "Meteorologist-A", "Meteorologist"),
  person("rahul-yadav", "Rahul Yadav", "Scientific Assistant", "Support"),
  person("ganesh-mistry", "Ganesh Mistry", "MTS", "Support"),
];

function firstResult(results: ValidationResult[]): ValidationResult {
  expect(results.length).toBeGreaterThan(0);
  return results[0]!;
}

describe("checkDuplicateDuty", () => {
  it("allows one duty per staff member per date and location", () => {
    const entries = [entry("aarti-thakur", "2026-10-29", "E", "MWO")];
    const results = checkDuplicateDuty(entries);
    expect(results).toEqual([]);
  });

  it("flags a second duty for the same staff on the same date and location", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "E", "MWO"),
      entry("aarti-thakur", "2026-10-29", "N", "MWO"),
    ];
    const results = checkDuplicateDuty(entries);
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.rule_id).toBe("DUPLICATE_DUTY");
    expect(r.severity).toBe("FAIL");
    expect(r.staff_id).toBe("aarti-thakur");
    expect(r.date).toBe("2026-10-29");
    expect(r.duty).toBe("N");
  });

  it("allows the same staff on the same date at a different location", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "E", "MWO"),
      entry("aarti-thakur", "2026-10-29", "EJ", "Juhu"),
    ];
    const results = checkDuplicateDuty(entries);
    expect(results).toEqual([]);
  });

  it("allows different staff on the same date and duty", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "E", "MWO"),
      entry("amit-kumar", "2026-10-29", "E", "MWO"),
    ];
    const results = checkDuplicateDuty(entries);
    expect(results).toEqual([]);
  });

  it("returns no results for an empty roster", () => {
    const results = checkDuplicateDuty([]);
    expect(results).toEqual([]);
  });

  it("returns no results when the rule is disabled", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "E", "MWO"),
      entry("aarti-thakur", "2026-10-29", "N", "MWO"),
    ];
    const results = checkDuplicateDuty(entries, { enabled: false });
    expect(results).toEqual([]);
  });
});

describe("checkMinStaffing", () => {
  it("flags a shift below minimum staffing", () => {
    const entries = [entry("aarti-thakur", "2026-10-29", "M", "MWO")];
    const config = { M: { Meteorologist: 2 } };
    const results = checkMinStaffing(entries, staff, config);
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.rule_id).toBe("MIN_STAFFING");
    expect(r.severity).toBe("FAIL");
    expect(r.message).toContain("1 assigned, 2 required");
  });

  it("passes when minimum staffing is met exactly", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "M", "MWO"),
      entry("amit-kumar", "2026-10-29", "M", "MWO"),
    ];
    const config = { M: { Meteorologist: 2 } };
    const results = checkMinStaffing(entries, staff, config);
    expect(results).toEqual([]);
  });

  it("passes when above minimum staffing", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "M", "MWO"),
      entry("amit-kumar", "2026-10-29", "M", "MWO"),
      entry("rahul-yadav", "2026-10-29", "M", "MWO"),
    ];
    const config = { M: { Meteorologist: 2, Support: 1 } };
    const results = checkMinStaffing(entries, staff, config);
    expect(results).toEqual([]);
  });

  it("returns STAFFING_RULE_NOT_CONFIGURED when no shift config exists", () => {
    const entries = [entry("aarti-thakur", "2026-10-29", "M", "MWO")];
    const results = checkMinStaffing(entries, staff, {});
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.severity).toBe("STAFFING_RULE_NOT_CONFIGURED");
    expect(r.message).toContain("No minimum staffing configured");
  });

  it("returns STAFFING_RULE_NOT_CONFIGURED when group config is missing", () => {
    const entries = [entry("aarti-thakur", "2026-10-29", "M", "MWO")];
    const config = { M: { Support: 1 } };
    const results = checkMinStaffing(entries, staff, config);
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.severity).toBe("STAFFING_RULE_NOT_CONFIGURED");
  });

  it("checks each shift and group independently", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "M", "MWO"),
      entry("ganesh-mistry", "2026-10-29", "M", "MWO"),
      entry("rahul-yadav", "2026-10-29", "E", "MWO"),
    ];
    const config = {
      M: { Meteorologist: 1, Support: 1 },
      E: { Support: 2 },
    };
    const results = checkMinStaffing(entries, staff, config);
    // M shift: Meteorologist 1 (aarti-thakur) OK, Support 1 (ganesh-mistry) OK.
    // E shift: Support 1 (rahul-yadav) < 2 required → FAIL.
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.severity).toBe("FAIL");
    expect(r.duty).toBe("E");
  });
});

describe("checkRestPeriod", () => {
  it("flags a rest period violation between consecutive duties", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "N", "MWO"),
      entry("aarti-thakur", "2026-10-30", "M", "MWO"),
    ];
    const config = { enabled: true, minHours: 25 };
    const results = checkRestPeriod(entries, config);
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.rule_id).toBe("REST_PERIOD");
    expect(r.severity).toBe("FAIL");
    expect(r.staff_id).toBe("aarti-thakur");
    expect(r.date).toBe("2026-10-30");
  });

  it("passes when rest period is sufficient", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "N", "MWO"),
      entry("aarti-thakur", "2026-10-31", "M", "MWO"),
    ];
    const config = { enabled: true, minHours: 24 };
    const results = checkRestPeriod(entries, config);
    expect(results).toEqual([]);
  });

  it("skips same-day duties (handled by duplicate duty rule)", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "E", "MWO"),
      entry("aarti-thakur", "2026-10-29", "N", "MWO"),
    ];
    const config = { enabled: true, minHours: 24 };
    const results = checkRestPeriod(entries, config);
    expect(results).toEqual([]);
  });

  it("returns NOT_EVALUATED when no minHours is configured", () => {
    const entries = [entry("aarti-thakur", "2026-10-29", "N", "MWO")];
    const results = checkRestPeriod(entries, { enabled: true });
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.severity).toBe("NOT_EVALUATED");
  });

  it("returns no results when the rule is disabled", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "N", "MWO"),
      entry("aarti-thakur", "2026-10-30", "M", "MWO"),
    ];
    const results = checkRestPeriod(entries, { enabled: false });
    expect(results).toEqual([]);
  });

  it("evaluates rest per staff member independently", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "N", "MWO"),
      entry("aarti-thakur", "2026-10-30", "M", "MWO"),
      entry("amit-kumar", "2026-10-29", "N", "MWO"),
      entry("amit-kumar", "2026-10-31", "M", "MWO"),
    ];
    const config = { enabled: true, minHours: 25 };
    const results = checkRestPeriod(entries, config);
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.staff_id).toBe("aarti-thakur");
  });
});

describe("checkDesignationEligibility", () => {
  it("flags an ineligible designation for a duty", () => {
    const entries = [
      entry("ganesh-mistry", "2026-10-29", "N", "MWO"),
    ];
    // MTS is only eligible for N at Juhu, not MWO.
    const config = {
      "MTS": { "N": ["Juhu"] },
    };
    const results = checkDesignationEligibility(entries, staff, config);
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.rule_id).toBe("DESIGNATION_ELIGIBILITY");
    expect(r.severity).toBe("FAIL");
    expect(r.message).toContain("not eligible");
  });

  it("passes when designation is eligible for the duty and location", () => {
    const entries = [
      entry("ganesh-mistry", "2026-10-29", "N", "MWO"),
    ];
    const config = {
      "MTS": { "N": ["MWO", "Juhu"] },
    };
    const results = checkDesignationEligibility(entries, staff, config);
    expect(results).toEqual([]);
  });

  it("returns NEEDS_ADMIN_REVIEW when no matrix is configured", () => {
    const entries = [entry("aarti-thakur", "2026-10-29", "M", "MWO")];
    const results = checkDesignationEligibility(entries, staff, {});
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.severity).toBe("NEEDS_ADMIN_REVIEW");
  });

  it("returns NEEDS_ADMIN_REVIEW when designation is not in the matrix", () => {
    const entries = [entry("aarti-thakur", "2026-10-29", "M", "MWO")];
    const config = {
      "MTS": { "N": ["MWO"] },
    };
    const results = checkDesignationEligibility(entries, staff, config);
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.severity).toBe("NEEDS_ADMIN_REVIEW");
  });

  it("returns NEEDS_ADMIN_REVIEW when staff is not in the register", () => {
    const entries = [entry("unknown-staff", "2026-10-29", "M", "MWO")];
    const config = {
      "Meteorologist-A": { "M": ["MWO"] },
    };
    const results = checkDesignationEligibility(entries, staff, config);
    expect(results).toHaveLength(1);
    const r = firstResult(results);
    expect(r.severity).toBe("NEEDS_ADMIN_REVIEW");
  });
});

describe("validateRoster", () => {
  it("merges results from all enabled rules", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "E", "MWO"),
      entry("aarti-thakur", "2026-10-29", "N", "MWO"),
    ];
    const results = validateRoster(entries, staff);
    // Duplicate duty FAIL + min staffing STAFFING_RULE_NOT_CONFIGURED (no config)
    // + rest period NOT_EVALUATED (no minHours) + eligibility NEEDS_ADMIN_REVIEW
    expect(results.length).toBeGreaterThan(0);
    const ruleIds = new Set(results.map((r) => r.rule_id));
    expect(ruleIds.has("DUPLICATE_DUTY")).toBe(true);
    expect(ruleIds.has("MIN_STAFFING")).toBe(true);
    expect(ruleIds.has("REST_PERIOD")).toBe(true);
    expect(ruleIds.has("DESIGNATION_ELIGIBILITY")).toBe(true);
  });

  it("returns an empty result list for a valid roster with full config", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "M", "MWO"),
      entry("amit-kumar", "2026-10-29", "E", "MWO"),
    ];
    const config = {
      duplicateDuty: { enabled: true },
      minStaffing: {
        M: { Meteorologist: 1 },
        E: { Meteorologist: 1 },
      },
      restPeriod: { enabled: true, minHours: 8 },
      designationEligibility: {
        "Meteorologist-A": { "M": ["MWO"], "E": ["MWO"] },
      },
    };
    const results = validateRoster(entries, staff, config);
    expect(results).toEqual([]);
  });

  it("preserves affected staff, date, duty and rule in every result", () => {
    const entries = [
      entry("aarti-thakur", "2026-10-29", "M", "MWO"),
      entry("aarti-thakur", "2026-10-29", "E", "MWO"),
    ];
    const results = validateRoster(entries, staff);
    for (const result of results) {
      expect(result.staff_id).toBe("aarti-thakur");
      expect(result.date).toBe("2026-10-29");
      expect(result.rule_id).toBeDefined();
      expect(result.message).toBeDefined();
      expect(result.evaluated_at).toBeDefined();
    }
  });
});
