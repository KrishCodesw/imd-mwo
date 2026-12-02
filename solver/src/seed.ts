import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { isoDateSchema } from "./contracts.js";
import {
  DESIGNATIONS,
  DUTY_CODES,
  GROUPS,
  LEAVE_TYPES,
  type Designation,
  type Group,
} from "./domain.js";

/**
 * Repeatable seed process for `seed/`.
 *
 * The seed files are the fixture for tests and the source for Track A's database
 * seeding. This module reads them, validates them against the draft contracts and
 * derives stable ids from names, so running it twice produces the same records and
 * no manual edits are needed. It never writes to the files.
 *
 * See `seed/README.md`.
 */

export const staffSeedRowSchema = z
  .object({
    name: z.string().min(1),
    designation: z.enum(DESIGNATIONS),
    group: z.enum(GROUPS),
  })
  .strict();

export const staffSeedSchema = z.array(staffSeedRowSchema);

export const dutyArrangementRowSchema = z
  .object({
    sheet_date: isoDateSchema,
    location: z.enum(["MWO", "Juhu"]),
    date: isoDateSchema,
    name: z.string().min(1),
    designation: z.enum(DESIGNATIONS),
    duty: z.enum(DUTY_CODES),
    leave_type: z.enum(LEAVE_TYPES).nullable(),
    remark: z.string(),
    kind: z.enum(["roster", "leave", "cover", "cancelled"]),
  })
  .strict();

export const dutyArrangementSheetSchema = z.array(dutyArrangementRowSchema);

export type StaffSeedRow = z.infer<typeof staffSeedRowSchema>;
export type DutyArrangementRow = z.infer<typeof dutyArrangementRowSchema>;

export interface SeedStaff {
  id: string;
  name: string;
  designation: Designation;
  group: Group;
}

export interface SeedDutyArrangement extends DutyArrangementRow {
  staff_id: string;
}

export interface Seed {
  staff: SeedStaff[];
  dutyArrangements: SeedDutyArrangement[];
}

/**
 * Deterministic id for a person, derived from the name on the sheets.
 * Track A's database owns the real primary key; this id only has to be stable
 * between runs of the seed process.
 */
export function seedId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeStaff(rows: StaffSeedRow[]): SeedStaff[] {
  const seen = new Set<string>();
  const staff = rows.map((row) => {
    const id = seedId(row.name);
    if (!id) {
      throw new Error(`Cannot derive an id from staff name "${row.name}".`);
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate staff name after normalisation: "${row.name}" -> "${id}".`);
    }
    seen.add(id);
    return { id, name: row.name, designation: row.designation, group: row.group };
  });
  return staff.sort((a, b) => a.id.localeCompare(b.id));
}

export function normalizeDutyArrangements(
  rows: DutyArrangementRow[],
  staff: SeedStaff[],
): SeedDutyArrangement[] {
  const byName = new Map(staff.map((person) => [person.name, person]));
  return rows.map((row) => {
    const person = byName.get(row.name);
    if (!person) {
      throw new Error(`Duty arrangement for unknown staff member "${row.name}".`);
    }
    if (person.designation !== row.designation) {
      throw new Error(
        `Designation mismatch for "${row.name}": seed/staff.json says ` +
          `"${person.designation}", the sheet says "${row.designation}".`,
      );
    }
    return { ...row, staff_id: person.id };
  });
}

export function readJsonFile(path: string | URL): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

/**
 * Walk up from this module until the folder that contains `seed/staff.json`.
 * Works both from `solver/src` (tests) and from `solver/dist` (build output).
 */
function findRepoRoot(start: string): string {
  let directory = start;
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(join(directory, "seed", "staff.json"))) {
      return directory;
    }
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  throw new Error(`Could not find seed/staff.json above ${start}.`);
}

export function seedDirectory(): string {
  return join(findRepoRoot(dirname(fileURLToPath(import.meta.url))), "seed");
}

/** Resolve a path inside `seed/`. */
export function seedPath(fileName: string): string {
  return join(seedDirectory(), fileName);
}

export function loadStaff(path: string | URL = seedPath("staff.json")): SeedStaff[] {
  return normalizeStaff(staffSeedSchema.parse(readJsonFile(path)));
}

export function loadDutyArrangements(
  path: string | URL = seedPath("sample_duty_arrangements.json"),
  staff: SeedStaff[] = loadStaff(),
): SeedDutyArrangement[] {
  return normalizeDutyArrangements(dutyArrangementSheetSchema.parse(readJsonFile(path)), staff);
}

/**
 * Load the whole seed set. Calling this twice returns deeply equal data, which is
 * what makes the process repeatable without manual edits.
 */
export function loadSeed(): Seed {
  const staff = loadStaff();
  return { staff, dutyArrangements: loadDutyArrangements(undefined, staff) };
}
