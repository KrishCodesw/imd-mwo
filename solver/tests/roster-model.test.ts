import { describe, expect, it, vi } from "vitest";
import {
  isSolverAvailable,
  solveRoster,
  unavailableKey,
  type RosterRequest,
} from "../src/roster-model.js";
import { loadSeed } from "../src/seed.js";

// CI runners are slower than a laptop; a solve is normally milliseconds.
vi.setConfig({ testTimeout: 30_000 });

const solverAvailable = await isSolverAvailable();

if (!solverAvailable) {
  console.warn(
    "[solver] @ortools-node/cp-sat has no prebuilt binary for this platform " +
      `(${process.platform}-${process.arch}), so the solve tests are skipped. ` +
      "See docs/decisions/0002-solver-package.md.",
  );
}

const DAYS = ["2026-10-29", "2026-10-30"];
const SHIFTS = ["M", "E", "N"];

/** Two real days from the sample sheets, with the approved leave removed. */
function requestFromSeed(overrides: Partial<RosterRequest> = {}): RosterRequest {
  const seed = loadSeed();
  const unavailable = new Set(
    seed.dutyArrangements
      .filter((row) => row.kind === "leave" && DAYS.includes(row.date))
      .map((row) => unavailableKey(row.staff_id, row.date)),
  );
  return {
    days: DAYS,
    staff: seed.staff.map((person) => ({ id: person.id, group: person.group })),
    shifts: SHIFTS,
    // Assumption, not a confirmed rule: question 3 in docs/rules.md.
    minStaffing: {
      M: { Meteorologist: 1, Support: 1 },
      E: { Meteorologist: 1, Support: 1 },
      N: { Meteorologist: 1, Support: 1 },
    },
    unavailable,
    ...overrides,
  };
}

describe.skipIf(!solverAvailable)("roster model (CP-SAT proof of concept)", () => {
  it("covers minimum staffing with no gaps", async () => {
    const solution = await solveRoster(requestFromSeed());
    expect(["optimal", "feasible"]).toContain(solution.status);
    expect(solution.unfilled).toEqual([]);
    expect(solution.assignments.length).toBeGreaterThan(0);
  });

  it("assigns at most one shift per person per day", async () => {
    const solution = await solveRoster(requestFromSeed());
    const perPersonDay = new Map<string, number>();
    for (const assignment of solution.assignments) {
      const key = unavailableKey(assignment.staff_id, assignment.date);
      perPersonDay.set(key, (perPersonDay.get(key) ?? 0) + 1);
    }
    for (const [key, count] of perPersonDay) {
      expect(count, `duplicate duty for ${key}`).toBe(1);
    }
  });

  it("never assigns someone who is on approved leave", async () => {
    const request = requestFromSeed();
    const solution = await solveRoster(request);
    expect(solution.assignments.length).toBeGreaterThan(0);
    for (const assignment of solution.assignments) {
      expect(request.unavailable?.has(unavailableKey(assignment.staff_id, assignment.date))).toBe(
        false,
      );
    }
  });

  it("reports unfilled slots instead of failing when staffing cannot be met", async () => {
    const solution = await solveRoster(
      requestFromSeed({
        minStaffing: {
          M: { Meteorologist: 50 },
          E: { Meteorologist: 50 },
          N: { Meteorologist: 50 },
        },
      }),
    );
    expect(["optimal", "feasible"]).toContain(solution.status);
    expect(solution.unfilled.length).toBeGreaterThan(0);
    for (const slot of solution.unfilled) {
      expect(slot.missing).toBeGreaterThanOrEqual(1);
    }
  });

  it("keeps the night-to-morning rest rule when it is enabled", async () => {
    const solution = await solveRoster(
      requestFromSeed({
        days: ["2026-11-02", "2026-11-03"],
        staff: [
          { id: "a", group: "Meteorologist" },
          { id: "b", group: "Meteorologist" },
        ],
        shifts: ["M", "N"],
        minStaffing: { M: { Meteorologist: 1 }, N: { Meteorologist: 1 } },
        restAfterNight: true,
      }),
    );
    expect(["optimal", "feasible"]).toContain(solution.status);
    for (const person of ["a", "b"]) {
      const night = solution.assignments.some(
        (entry) => entry.staff_id === person && entry.date === "2026-11-02" && entry.shift === "N",
      );
      const morning = solution.assignments.some(
        (entry) => entry.staff_id === person && entry.date === "2026-11-03" && entry.shift === "M",
      );
      expect(night && morning, `${person} works night then morning`).toBe(false);
    }
  });

  it("returns the same optimal result for the same input", async () => {
    const first = await solveRoster(requestFromSeed());
    const second = await solveRoster(requestFromSeed());
    // Several assignments can be equally good; the objective must not drift.
    expect(second.status).toBe(first.status);
    expect(second.objective).toBe(first.objective);
    expect(second.unfilled).toEqual(first.unfilled);
  });
});
