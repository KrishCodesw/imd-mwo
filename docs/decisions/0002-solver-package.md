# 0002: Solver package for the proof of concept

Status: proposed (conditional go, Linux only)  
Date: 2026-12-02

## Context

Google OR-Tools has no official TypeScript binding. Decision
[0001](0001-stack.md) selected the community package `@ortools-node/cp-sat` for a proof
of concept before it is used in production. This record is the result of that proof of
concept. It does not change the stack decision.

## What was tested

- Package: `@ortools-node/cp-sat@9.15.0-node.0-rc.0` (Apache-2.0, published 2026-05-08,
  community maintained, one maintainer, no stable release yet).
- Installed size: 313 MB, which includes prebuilt binaries for `linux-x64` (glibc),
  `linux-arm64` (glibc), `darwin-x64` and `darwin-arm64`.
- Node.js 22.23.5 on Linux x64 glibc (Docker `node:22-slim`) and Node.js 24.16.0 on
  Windows x64.
- Model: 16 staff, 2 days, shifts M/E/N, at most one shift per person per day,
  approved leave removed, minimum staffing per shift and group, soft coverage, optional
  night-to-morning rest rule.

## Results

| Check | Result |
|---|---|
| `npm install` on Windows | Passes, but pulls 313 MB |
| Load and solve on Windows x64 | **Fails**: no prebuilt binary for `win32-x64` |
| Load and solve on Linux x64 glibc | Passes |
| Node.js 22 on Linux | Passes |
| Linear constraints, exactly-one, at-most-one, bool-or, all-different, element, abs-equality, bool implication | Pass |
| Reified linear constraint (`addImplication(bool, boundedExpr)`, the README's `onlyEnforceIf`) | **Throws** a protobuf encoding error |
| Solve 16 staff × 2 days | Optimal in about 10 ms with 8 search workers |
| One search worker | Does not prove optimality and uses the full time limit |
| README quick start | Does not run as written: `onlyEnforceIf` is not implemented |

The model, the platform probe and the constraint checks are in `solver/src/roster-model.ts`
and `solver/tests/roster-model.test.ts`. The platform probe is what makes the tests skip
on unsupported platforms instead of failing.

## Decision

**Conditional go, Linux only.**

The package is usable for the solver work in CI and on a Linux deployment target. It is
not usable on the Windows development machines the team has today, and it is not
production-ready.

Conditions:

1. Do not use reified linear constraints. Express "if A then B" as a boolean clause,
   for example `addBoolOr(a.not(), b.not())`. This covers the rest rules we need.
2. Pin the exact version. It is a release candidate, not a stable release.
3. Run the solver in CI and on Linux. Windows developers run it through Docker or WSL;
   the solve tests skip with a printed reason on Windows.
4. Re-check this decision when a stable release appears, or when the protobuf bug is
   fixed. A stable release is the exit condition for production use.
5. If the package stalls, the fallback is an OR-Tools Python sidecar behind the same
   `docs/contracts/solver-input.schema.json` contract. No other code needs to change.

## Alternatives considered

| Alternative | Why not now |
|---|---|
| Python OR-Tools sidecar | Official and mature, but adds a Python service and a second runtime. Keep as the fallback. |
| `ortools-node` (other community package) | Not evaluated. Also Linux-only prebuilds. |
| Hand-written heuristics | Not an optimisation; cannot report the best cover option. |

## Limits of the proof of concept

- Only MWO shifts M, E and N. Juhu codes (MJ, EJ) and D1 are out of scope.
- Every rule is a configurable assumption. None are confirmed MWO rules.
- No fairness objective, no swaps or ledger, no multi-day rest rules beyond
  night-to-morning.
- The solver is a library only. It does not write to the roster; the admin approves
  proposals first.
