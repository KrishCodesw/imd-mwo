# MWO Duty Roster System

A web app for MWO Mumbai that replaces the daily manual Excel "Duty Arrangement" sheets:
default roster, admin edits, leave and attendance, staffing checks, suggested cover,
the generated duty arrangement sheet, and notifications. The admin approves every change.

## Layout

| Folder | What lives here | Track owner |
|---|---|---|
| `services/api` | Backend: roster, leave, swap ledger, notifications | A |
| `apps/web` | Frontend: login, roster grid, attendance, suggestions, staff view | B |
| `solver` | Validation and cover solver (pure Python, tested) | C |
| `docs` | Rules, assumptions, decisions, contracts, user guide | all |
| `seed` | Staff list and sample duty arrangements from the 28 and 29 Oct 2026 sheets | all |

## Start here

1. Read `docs/rules.md`. Several rules are still open and block specific work.
2. Copy `.env.example` to `.env`, then run `docker compose up -d` to start the database.
3. Pick an issue from the current GitHub Milestone with your track label.

## Working rules

- `main` is always working. Never push to it; open a pull request.
- Branch names: `a/roster-api`, `b/roster-grid`, `c/validation` (track letter, then topic).
- Every pull request needs one review from someone else. Rotation: A reviews B, B reviews C, C reviews A.
- Issue titles start with their point estimate, for example `[3] Roster API: month endpoint`.
- Change anything in `docs/contracts` only with a pull request all three approve.
- Done means: merged to `main`, CI green, tests for new logic, docs updated if a rule or contract changed.

## Stack

Not decided yet. Proposal: Next.js (TypeScript), FastAPI, PostgreSQL, OR-Tools, Docker, GitHub Actions.
Record the decision in `docs/decisions/0001-stack.md`.
