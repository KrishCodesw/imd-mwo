# solver — Track C

Owner: Yash

Duty validation and cover optimisation. Keep solver input and output aligned with
`docs/contracts/`.

## Status

Phase 0 proof of concept complete. The go/no-go result is
[decision 0002](../docs/decisions/0002-solver-package.md): **conditional go, Linux only**.

- Works on Linux x64 (CI and deployment) and macOS.
- Does **not** run on Windows: `@ortools-node/cp-sat` ships no `win32-x64` binary.
  Use Docker or WSL, or expect the solve tests to skip with a printed reason.
- Do not use reified linear constraints (`onlyEnforceIf`). Use `addBoolOr` instead.

## Layout

| File | Purpose |
|---|---|
| `src/domain.ts` | Assumed vocabulary: designations, groups, duty codes, leave types |
| `src/contracts.ts` | Zod schemas mirroring `docs/contracts/*.schema.json` |
| `src/seed.ts` | Repeatable seed loader with deterministic ids |
| `src/roster-model.ts` | CP-SAT proof of concept |
| `tests/` | Contract, seed and solver tests |

## Commands

```bash
npm run typecheck:solver
npm run lint:solver
npm run test:solver
npm run build:solver
```

Run the solver tests on Windows through Docker:

```bash
docker run --rm -v "$PWD:/work" -w /work/solver node:22-slim \
  node ../node_modules/vitest/vitest.mjs run
```

## What the proof of concept does

Given a set of days, staff, shifts and a minimum staffing configuration, it assigns
people to shifts so that:

- nobody has more than one shift per day,
- approved leave is respected,
- minimum headcount per shift and group is met where possible,
- an optional night-to-morning rest rule holds when enabled,
- shortfalls are reported as `unfilled` instead of making the model infeasible.

It does not write to the roster. It returns proposals; the admin approves them first.

## Rules

Only implement rules confirmed in `docs/rules.md`. Minimum staffing, rest rules and
cross-designation cover are still open, so they are configuration and are recorded in
`docs/assumptions.md`. Never hard-code them.

## Next

Phase 1 is issue #6: roster validation and the read-only roster view.
