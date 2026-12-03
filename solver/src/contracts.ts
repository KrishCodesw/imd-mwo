import { z } from "zod";

/**
 * Runtime schemas for the solver contracts in `docs/contracts/`.
 *
 * `docs/contracts/*.schema.json` is the published contract. These Zod schemas
 * mirror it for the solver, and `tests/contracts.test.ts` checks that both
 * accept the same examples, so the two cannot drift apart silently.
 */

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected an ISO date, for example 2026-10-29");

export const staffSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    designation: z.string().min(1),
    group: z.string().min(1),
  })
  .strict();

export const rosterEntrySchema = z
  .object({
    staff_id: z.string().min(1),
    date: isoDateSchema,
    duty: z.string().min(1),
  })
  .strict();

export const leaveEntrySchema = z
  .object({
    staff_id: z.string().min(1),
    date: isoDateSchema,
    type: z.string().min(1),
    vacated_duty: z.string().nullable(),
  })
  .strict();

/** shift -> group -> minimum headcount. Loaded from configuration, never hard-coded. */
export const minStaffingSchema = z.record(
  z.string().min(1),
  z.record(z.string().min(1), z.number().int().min(0)),
);

export const solverRulesSchema = z
  .object({
    min_staffing: minStaffingSchema,
    /**
     * Assumption, not a confirmed rule (question 4 in `docs/rules.md`).
     * When true, a night duty blocks the morning duty on the next day.
     */
    rest_after_night: z.boolean().optional(),
  })
  .strict();

export const solverInputSchema = z
  .object({
    rules: solverRulesSchema,
    staff: z.array(staffSchema),
    roster: z.array(rosterEntrySchema),
    leaves: z.array(leaveEntrySchema),
    ledger: z.array(z.record(z.string(), z.unknown())).optional(),
  })
  .strict();

export const solverProposalSchema = z
  .object({
    staff_id: z.string().min(1),
    date: isoDateSchema,
    shift: z.string().min(1),
    covers_staff_id: z.string().nullable().optional(),
    reason: z.string().min(1),
    score: z.number().optional(),
  })
  .strict();

export const solverUnfilledSchema = z
  .object({
    date: isoDateSchema,
    shift: z.string().min(1),
    group: z.string().min(1),
    missing: z.number().int().min(1),
  })
  .strict();

export const solverOutputSchema = z
  .object({
    proposals: z.array(solverProposalSchema),
    unfilled: z.array(solverUnfilledSchema),
  })
  .strict();

export type SolverInput = z.infer<typeof solverInputSchema>;
export type SolverOutput = z.infer<typeof solverOutputSchema>;
export type SolverRules = z.infer<typeof solverRulesSchema>;
