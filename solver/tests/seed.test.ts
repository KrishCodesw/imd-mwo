import { describe, expect, it } from "vitest";
import {
  dutyArrangementRowSchema,
  loadDutyArrangements,
  loadSeed,
  loadStaff,
  normalizeDutyArrangements,
  normalizeStaff,
  seedId,
  staffSeedRowSchema,
} from "../src/seed.js";

describe("seed process", () => {
  it("loads the sample staff and sheets", () => {
    const seed = loadSeed();
    expect(seed.staff).toHaveLength(16);
    expect(seed.dutyArrangements).toHaveLength(20);
  });

  it("is repeatable: loading twice gives identical records", () => {
    expect(loadSeed()).toEqual(loadSeed());
  });

  it("derives stable, unique, slug-shaped ids", () => {
    const staff = loadStaff();
    const ids = staff.map((person) => person.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
    expect(seedId("Aarti Thakur")).toBe("aarti-thakur");
    expect(seedId("  M.  Test ")).toBe("m-test");
  });

  it("resolves every sheet row to a known person with the same designation", () => {
    const staff = loadStaff();
    const byId = new Map(staff.map((person) => [person.id, person]));
    for (const row of loadDutyArrangements(undefined, staff)) {
      const person = byId.get(row.staff_id);
      expect(person, `unknown staff id ${row.staff_id}`).toBeDefined();
      expect(person?.designation).toBe(row.designation);
    }
  });

  it("rejects a sheet row for an unknown person", () => {
    const row = dutyArrangementRowSchema.parse({
      sheet_date: "2026-10-28",
      location: "MWO",
      date: "2026-10-29",
      name: "Nobody Here",
      designation: "MTS",
      duty: "M",
      leave_type: null,
      remark: "",
      kind: "roster",
    });
    expect(() => normalizeDutyArrangements([row], loadStaff())).toThrow(/unknown staff member/i);
  });

  it("rejects a designation that disagrees with the staff list", () => {
    const staff = loadStaff();
    const person = staff[0];
    expect(person).toBeDefined();
    const row = dutyArrangementRowSchema.parse({
      sheet_date: "2026-10-28",
      location: "MWO",
      date: "2026-10-29",
      name: person?.name,
      designation: "MTS",
      duty: "M",
      leave_type: null,
      remark: "",
      kind: "roster",
    });
    expect(() => normalizeDutyArrangements([row], staff)).toThrow(/designation mismatch/i);
  });

  it("rejects duplicate names after normalisation", () => {
    const base = { designation: "MTS" as const, group: "Support" as const };
    expect(() =>
      normalizeStaff([
        staffSeedRowSchema.parse({ ...base, name: "A B" }),
        staffSeedRowSchema.parse({ ...base, name: "a  b" }),
      ]),
    ).toThrow(/duplicate/i);
  });
});
