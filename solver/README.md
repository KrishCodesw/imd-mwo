# solver — Track C

Owner: Yash

Duty validation and cover optimisation.

## Target approach

- Google OR-Tools CP-SAT for constraint solving.
- TypeScript integration is the target.
- Evaluate `@ortools-node/cp-sat` with a small proof of concept before production use.
- Use Vitest for TypeScript tests.
- Keep solver input and output aligned with `docs/contracts/`.

## Phase 0 scope

Test package maturity, supported constraints, Node.js compatibility, Windows development and Linux deployment. Record a go/no-go decision and the limits of the proof of concept.

The repository currently contains a Python solver prototype and pytest checks. Keep these checks in CI until the TypeScript proof of concept is accepted. Do not treat the Python prototype or the community TypeScript package as production-ready.

Only implement rules that are confirmed in `docs/rules.md`. Use configurable assumptions for rules that are still open.
