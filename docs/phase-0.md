# Phase 0: project setup and validation

Phase 0 prepares the project for parallel feature work. It does not define unconfirmed MWO duty rules.

## Completed in the initial setup

- [x] Confirm team ownership: A — Krish, B — Bhummi, C — Yash.
- [x] Accept the TypeScript-first technology stack.
- [x] Add the Next.js and TypeScript frontend scaffold.
- [x] Add frontend checks to GitHub Actions.
- [x] Keep the existing PostgreSQL Docker Compose service.
- [x] Keep the current Python solver checks while the TypeScript solver proof of concept is in progress.

## Remaining Phase 0 work

| Work | Owner | Result |
|---|---|---|
| Confirm duty, leave, staffing and approval rules with the MWO admin | A — Krish | Update `docs/rules.md`; do not code unconfirmed rules |
| Review the draft data model and set up Prisma | A — Krish | Prisma schema and migration plan |
| Scaffold Fastify + TypeScript API | A — Krish | Health endpoint and API project checks |
| Define roster and leave API contracts | A — Krish, review by B and C | Versioned contract in `docs/contracts/` |
| Test the OR-Tools TypeScript package | C — Yash | Small proof of concept and go/no-go record |
| Review the frontend scaffold and build the first roster view | B — Bhummi | Roster grid using sample data |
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
