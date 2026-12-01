# solver — Track C

Owner: Yash

Duty validation and cover optimisation.

## Target approach

- Google OR-Tools CP-SAT for constraint solving.
- TypeScript integration is the project requirement.
- Evaluate `@ortools-node/cp-sat` with a small proof of concept before production use.
- Use Vitest for tests.
- Keep solver input and output aligned with `docs/contracts/`.

## Phase 0 scope

Test package maturity, supported constraints, Node.js compatibility, Windows development and Linux deployment. Record a go/no-go decision and the limits of the proof of concept.

Do not treat the community TypeScript package as production-ready until the proof of concept passes.

Only implement rules that are confirmed in `docs/rules.md`. Use configurable assumptions for rules that are still open.
