# Phase 0: project setup and validation

Phase 0 prepares the project for parallel feature work. It does not define unconfirmed MWO duty rules.

## Completed

- [x] Confirm team ownership: A — Krish, B — Bhummi, C — Yash.
- [x] Accept the TypeScript-first technology stack.
- [x] Add the Next.js and TypeScript frontend scaffold.
- [x] Add frontend checks to GitHub Actions.
- [x] Add the Fastify API workspace and health endpoint.
- [x] Add the initial Prisma PostgreSQL datasource configuration.
- [x] Add PostgreSQL health checks to Docker Compose.
- [x] Add API typecheck, lint, test, Prisma validation and build checks to CI.
- [x] Add solver, contract and seed checks to CI.
- [x] Build the solver proof of concept and record a go/no-go decision (decision 0002).

## Remaining Phase 0 work

| Work | Owner | Result |
|---|---|---|
| Confirm duty, leave, staffing and approval rules with the MWO admin | A — Krish | Update `docs/rules.md`; do not code unconfirmed rules |
| Review the draft data model against confirmed rules | A — Krish | Reviewed Prisma schema and migration plan |
| Define roster and leave API contracts | A — Krish, review by B and C | Versioned contract in `docs/contracts/` |
| Test the OR-Tools TypeScript package | C — Yash | Proof of concept done; decision [0002](decisions/0002-solver-package.md) is conditional go, Linux only |
| Build the first roster view | B — Bhummi | Roster grid using sample data |
| Confirm hosting, notification channel and IMD integration | A — Krish | Recorded decisions after admin input |

## Exit conditions

Phase 0 is complete when:

1. The operational rules needed for the first roster flow are confirmed or clearly marked as configurable assumptions.
2. The Prisma data model is reviewed against those rules.
3. Fastify and Next.js run locally.
4. The API contracts are agreed by all three tracks.
5. The solver proof of concept has a recorded go/no-go result.
6. CI checks pass for the active code.

Do not start production roster generation or automatic cover assignment before the related operational rules are confirmed.
