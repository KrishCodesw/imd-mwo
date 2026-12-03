import {
  CpModel,
  CpSolver,
  CpSolverStatus,
  type BoolVar,
  type LinearExpr,
} from "@ortools-node/cp-sat";

/**
 * Proof of concept: assign people to MWO shifts with CP-SAT.
 *
 * Scope is deliberately small. It exercises the constraint types the roster
 * problem needs, not the full duty rules:
 *
 * - one shift per person per day (from the draft data model),
 * - approved leave removes a person from the day (from the sample sheets),
 * - minimum headcount per shift and group, read from configuration,
 * - an optional night-to-morning rest rule, off by default because question 4
 *   in `docs/rules.md` is not answered,
 * - unfilled slots are reported instead of making the model infeasible.
 *
 * Nothing here encodes a confirmed MWO rule. See `docs/assumptions.md`.
 */

export interface SolverStaffInput {
  id: string;
  group: string;
}

export interface RosterRequest {
  /** ISO dates to cover. */
  days: string[];
  staff: SolverStaffInput[];
  /** Shift codes to assign, for example `["M", "E", "N"]`. */
  shifts: string[];
  /** shift -> group -> minimum headcount. Missing entries mean no requirement. */
  minStaffing: Record<string, Record<string, number>>;
  /** `staffId|date` pairs that cannot be assigned, for example approved leave. */
  unavailable?: ReadonlySet<string>;
  /** Assumption, default off. Question 4 in `docs/rules.md`. */
  restAfterNight?: boolean;
}

export interface RosterAssignment {
  staff_id: string;
  date: string;
  shift: string;
}

export interface UnfilledSlot {
  date: string;
  shift: string;
  group: string;
  missing: number;
}

export type SolverStatus = "optimal" | "feasible" | "infeasible" | "model_invalid" | "unknown";

export interface RosterSolution {
  status: SolverStatus;
  assignments: RosterAssignment[];
  unfilled: UnfilledSlot[];
  objective: number;
}

export interface SolveOptions {
  maxTimeInSeconds?: number;
  numSearchWorkers?: number;
  randomSeed?: number;
}

export const UNAVAILABLE_KEY_SEPARATOR = "|";

/** Weight that makes filling a slot more important than not over-staffing it. */
const UNFILLED_WEIGHT = 1000;

export function unavailableKey(staffId: string, date: string): string {
  return `${staffId}${UNAVAILABLE_KEY_SEPARATOR}${date}`;
}

function toStatus(status: CpSolverStatus): SolverStatus {
  switch (status) {
    case CpSolverStatus.OPTIMAL:
      return "optimal";
    case CpSolverStatus.FEASIBLE:
      return "feasible";
    case CpSolverStatus.INFEASIBLE:
      return "infeasible";
    case CpSolverStatus.MODEL_INVALID:
      return "model_invalid";
    default:
      return "unknown";
  }
}

function sumOf(model: CpModel, terms: LinearExpr[]): LinearExpr {
  let total: LinearExpr = model.newConstant(0n);
  for (const term of terms) {
    total = total.add(term);
  }
  return total;
}

export async function solveRoster(
  request: RosterRequest,
  options: SolveOptions = {},
): Promise<RosterSolution> {
  const model = new CpModel();

  const groups = [...new Set(request.staff.map((person) => person.group))].sort();
  const shifts = [...request.shifts];
  const unavailable = request.unavailable ?? new Set<string>();

  interface Variable {
    staff: SolverStaffInput;
    date: string;
    shift: string;
    variable: BoolVar;
  }

  const variables: Variable[] = [];

  for (const person of request.staff) {
    for (const date of request.days) {
      for (const shift of shifts) {
        const variable = model.newBoolVar(`${person.id}${UNAVAILABLE_KEY_SEPARATOR}${date}|${shift}`);
        variables.push({ staff: person, date, shift, variable });
        if (unavailable.has(unavailableKey(person.id, date))) {
          model.add(variable.eq(0));
        }
      }
    }
  }

  // One shift per person per day.
  for (const person of request.staff) {
    for (const date of request.days) {
      const dayVariables = variables
        .filter((entry) => entry.staff.id === person.id && entry.date === date)
        .map((entry) => entry.variable);
      if (dayVariables.length > 1) {
        model.addAtMostOne(...dayVariables);
      }
    }
  }

  // Night duty blocks the next day's morning duty. Assumption, off by default.
  if (request.restAfterNight) {
    for (const person of request.staff) {
      for (let index = 0; index < request.days.length - 1; index += 1) {
        const today = request.days[index];
        const tomorrow = request.days[index + 1];
        if (today === undefined || tomorrow === undefined) continue;
        const night = variables.find(
          (entry) => entry.staff.id === person.id && entry.date === today && entry.shift === "N",
        );
        const morning = variables.find(
          (entry) => entry.staff.id === person.id && entry.date === tomorrow && entry.shift === "M",
        );
        if (night && morning) {
          model.addBoolOr(night.variable.not(), morning.variable.not());
        }
      }
    }
  }

  // Coverage is soft: an unfilled slack variable absorbs a shortfall so the
  // solver reports gaps instead of failing.
  const slack: LinearExpr[] = [];
  for (const date of request.days) {
    for (const shift of shifts) {
      for (const group of groups) {
        const minimum = request.minStaffing[shift]?.[group] ?? 0;
        if (minimum <= 0) continue;
        const covered = variables
          .filter(
            (entry) => entry.date === date && entry.shift === shift && entry.staff.group === group,
          )
          .map((entry) => entry.variable);
        if (covered.length === 0) continue;
        const shortfall = model.newIntVar(0n, BigInt(minimum), `unfilled|${date}|${shift}|${group}`);
        slack.push(shortfall);
        model.addLinearConstraint(
          sumOf(model, covered).add(shortfall),
          BigInt(minimum),
          BigInt(minimum + covered.length),
        );
      }
    }
  }

  // Fill the minimum first: an unfilled slot must cost far more than an extra
  // assignment, otherwise the solver is free to leave a gap. Then avoid over-staffing.
  const assignmentsCost = sumOf(model, variables.map((entry) => entry.variable));
  const unfilledCost = sumOf(model, slack).mul(UNFILLED_WEIGHT);
  model.minimize(assignmentsCost.add(unfilledCost));

  const solver = new CpSolver();
  solver.parameters.maxTimeInSeconds = options.maxTimeInSeconds ?? 10;
  // One worker never proves optimality on a symmetric assignment problem and
  // simply burns the time limit. Multiple workers solve it in milliseconds.
  solver.parameters.numSearchWorkers = options.numSearchWorkers ?? 8;
  solver.parameters.randomSeed = options.randomSeed ?? 1;

  const status = toStatus(await solver.solve(model));

  const assignments: RosterAssignment[] =
    status === "optimal" || status === "feasible"
      ? variables
          .filter((entry) => solver.booleanValue(entry.variable))
          .map((entry) => ({ staff_id: entry.staff.id, date: entry.date, shift: entry.shift }))
          .sort(
            (a, b) =>
              a.date.localeCompare(b.date) ||
              a.shift.localeCompare(b.shift) ||
              a.staff_id.localeCompare(b.staff_id),
          )
      : [];

  const unfilled: UnfilledSlot[] = [];
  for (const date of request.days) {
    for (const shift of shifts) {
      for (const group of groups) {
        const minimum = request.minStaffing[shift]?.[group] ?? 0;
        if (minimum <= 0) continue;
        const assigned = assignments.filter(
          (entry) =>
            entry.date === date &&
            entry.shift === shift &&
            request.staff.find((person) => person.id === entry.staff_id)?.group === group,
        ).length;
        const missing = minimum - assigned;
        if (missing > 0) unfilled.push({ date, shift, group, missing });
      }
    }
  }

  return {
    status,
    assignments,
    unfilled,
    objective: status === "optimal" || status === "feasible" ? Number(solver.objectiveValue) : 0,
  };
}

/**
 * The community package ships prebuilt binaries for linux and darwin only.
 * This lets tests skip the solve on unsupported platforms instead of failing.
 */
export async function isSolverAvailable(): Promise<boolean> {
  try {
    const model = new CpModel();
    const value = model.newIntVar(0n, 1n, "probe");
    const solver = new CpSolver();
    solver.parameters.maxTimeInSeconds = 2;
    await solver.solve(model);
    solver.value(value);
    return true;
  } catch {
    return false;
  }
}
