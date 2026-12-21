# MWO Duty Roster System
A web app for MWO Mumbai. It will replace the daily manual Excel "Duty Arrangement" sheets with a default roster, admin edits, leave and attendance, staffing checks, cover suggestions, generated duty arrangement sheets and notifications.

The system suggests changes. An admin must approve each change before it affects the live roster or reaches staff.

## Team ownership

| Track | Owner | Main area |
|---|---|---|
| A | Krish | `services/api`, database and shared API contracts |
| B | Bhummi | `apps/web`, frontend and user experience |
| C | Yash | `solver`, validation and cover optimisation |

See [team ownership](docs/team-ownership.md) and [Phase 0 status](docs/phase-0.md).

## Repository layout

| Folder | Purpose | Owner |
|---|---|---|
| `services/api` | Fastify API, roster, leave, swap ledger and notifications | Track A |
| `apps/web` | Next.js frontend, roster grid, attendance, suggestions and staff view | Track B |
| `solver` | Duty validation and cover optimisation | Track C |
| `docs` | Rules, assumptions, decisions, contracts and user guide | All |
| `seed` | Sample staff and duty arrangement data | All |

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | Next.js + TypeScript |
| Backend | Fastify + TypeScript |
| Database | PostgreSQL |
| ORM and migrations | Prisma |
| Validation | Zod |
| API documentation | OpenAPI with Fastify Swagger |
| Solver | Google OR-Tools CP-SAT |
| Solver integration | TypeScript proof of concept required for `@ortools-node/cp-sat` |
| Tests | Vitest |
| Local services | Docker Compose |
| CI/CD | GitHub Actions |
| Package manager | npm workspaces |
| Fonts | Noto Sans |

The project uses TypeScript. The OR-Tools TypeScript package is not approved for production use yet. Track C must complete the proof of concept and record a go/no-go decision.

See [decision 0001](docs/decisions/0001-stack.md).

## Local development

Requirements: Node.js 22+, npm, Docker, and PostgreSQL access (local or Docker).

1. Copy `.env.example` to `.env` and fill in any required values.

   ```bash
   cp .env.example .env
   ```

2. Start PostgreSQL (choose one):

   **Option A — Docker:**
   ```bash
   docker compose up -d db
   ```

   **Option B — Local PostgreSQL:**
   Install PostgreSQL 18+, create a `roster` database and user, then point
   `DATABASE_URL` in `.env` at your local instance (`.env.example` and
   `scripts/dev-setup.sh` use port 5433).

3. Install JavaScript dependencies:

   ```bash
   npm install
   ```

4. Generate the Prisma client, apply migrations and seed the sample rosters and
   development accounts:

   ```bash
   npm run prisma:generate
   npm run prisma:migrate:deploy --workspace @imd-mwo/api
   npm run db:seed --workspace @imd-mwo/api
   ```

   Fill in `ACCESS_TOKEN_SECRET`, `SEED_ADMIN_*` and `SEED_EMPLOYEE_*` in `.env` first.
   The sample values are for local development only.

   Re-run `npm run db:seed --workspace @imd-mwo/api` after pulling a branch that adds a
   permission, a staff member or a sample roster row. Roles and permissions are database
   rows, so a migration does not grant them, and a missing permission only shows up as a
   `403 FORBIDDEN` on the new route. See `docs/assumptions.md`.

5. Start the API:

   ```bash
   npm run dev:api
   ```

   The API loads root `.env` automatically via `--env-file-if-exists`.

6. Start the frontend in another terminal:

   ```bash
   npm run dev:web
   ```

7. Check the API at `http://localhost:4000/health`. Open API docs at `http://localhost:4000/docs`. Open the frontend at `http://localhost:3000`.

The health route checks API liveness only. It does not confirm database readiness. Roster rules remain unconfirmed in `docs/rules.md`; do not treat sample data as operational policy.

## Signing in

The frontend signs in against the API with email and password. There is no public
registration: accounts are created by the seed from `SEED_ADMIN_*` and
`SEED_EMPLOYEE_*`.

- `/login` issues a short-lived access token and sets an HttpOnly refresh cookie.
- The access token stays in memory; a page reload restores the session from the
  refresh cookie.
- `/roster` requires a session. Admins can use the staged edit flow; employees
  have read-only access.
- `/account` lists active sessions, revokes individual sessions and signs out of
  every session.

The refresh cookie is scoped to `/api/auth` and is sent with credentials. Set
`CORS_ORIGIN` to the frontend origin and keep the frontend and API on the same
site (for example both on `localhost` in development).

## Read-only roster view

Users without `roster:write` (the seeded `EMPLOYEE` role) get the read-only roster
on `/roster`:

- The page shows a **Read-only access** badge and no edit toggle, template picker,
  draft bar or editing hints.
- Duty cells cannot be opened for editing, and the keyboard shortcuts for edit mode
  and undo are ignored.
- Staged drafts are only loaded for users with `roster:write`. A draft left in the
  browser by an admin session is never displayed to a read-only user.
- The API remains the authority: roster writes without `roster:write` return `403`.

To test it locally, sign in with the seeded employee account from
`SEED_EMPLOYEE_EMAIL` and `SEED_EMPLOYEE_PASSWORD`, then open `/roster`.

## Frontend write operations

Admins with `roster:write` can create, update, and delete through a staged draft flow on `/roster`:

- Toggle **Edit mode** on the roster page.
- Click any duty cell → choose a duty code chip (`M`, `E`, `N`, `OFF`) or delete (`✕`).
- Changes stage as **amber** pending items and appear in the **Draft Bar** side panel.
- Click **Submit changes** to write all staged entries to the Fastify API at once.
- An **Undo** toast appears for 5 seconds after submit.
- Drafts persist to `localStorage` (24-hour TTL, per month) so they survive refreshes.
  Drafts are loaded only for users with `roster:write`; read-only users never see them.
- Nothing is written to the API until you explicitly submit; nothing is shown as live until submitted.

## Duty sheet and Excel export

Administrators get a **Duty sheets** link (`/sheets`) in the main navigation:

- Pick a month, then **Submit month** to record the roster approval (`POST
  /api/rosters/:month/submissions`). The admin submission is the approval event;
  there is no second approver.
- **Generate sheet** stores a new duty arrangement sheet and writes one audit row.
  It never changes the live roster.
- The sheet table shows one row per staff member and duty date with the duty code,
  leave type, row kind and remark exactly as recorded. Generation warnings are shown
  verbatim; nothing is hidden or guessed.
- **Print / Save as PDF** opens the printable page (`GET /api/sheets/:id/print`)
  fetched with the access token, so use the browser's print command to save a PDF.
- **Export to Excel** downloads `duty-roster-YYYY-MM.xlsx`
  (`GET /api/rosters/:month/export.xlsx`).
- The audit history for the month lists roster changes, the submission, generated
  sheets and leave decisions, newest first.

The Excel workbook mirrors the roster grid: one worksheet per location (`MWO`, then
`Juhu`), one row per staff member, one column per day of the month and the duty code
copied verbatim. A day with no entry stays blank, because `-` and `OFF` are duty codes
with their own meaning. The export is the roster, so it carries no leave type or
remark. The roster page has the same **Export to Excel** button for every signed-in
user with `roster:read`.

Cancelled rows and cover remarks come from the approved cover and swap ledger
(`#10`). A generated sheet shows approved cover rows with
`In place of <duty> of <dd-mm-yyyy> — <reason>` and approved cancellation rows with
`Cancelled`. The `CANCELLED_ROWS_UNAVAILABLE` and `COVER_REMARKS_UNAVAILABLE`
warnings only appear when no ledger data is supplied. Attendance is not in the
sheet or the Excel export (decision 0004), even though the Phase 5 attendance
model and roster badges exist.
See `docs/decisions/0004-phase-2-mwo-decisions.md`,
`docs/decisions/0005-attendance.md` and `docs/decisions/0006-cover-swap-ledger.md`.

## Cover, swap and cancellation ledger

Administrators get a **Cover & swap** link (`/ledger`) in the main navigation:

- Pick a month to see the ledger records, their decision history and any
  detected reciprocal swap patterns.
- Propose a **cover** (one leg with a covering staff member), a **swap** (two
  reciprocal legs) or a **cancellation** (one leg, no covering staff member).
  A proposal records the original duty, covering staff, reason and history; it
  never changes the live roster.
- **Approve**, **reject** or **cancel** a proposal. Approval applies the change
  to the live roster in one transaction, re-checks the original duty, the
  covering staff member's active status, approved leave and existing assignment,
  and runs roster validation. Conflicts return `409` and change nothing.
- Approved covers and swaps mark the original entry `cancelled` and add a
  `cover` entry. Cancelling an approved change reverts those live entries and
  keeps the full history.
- The API permissions are `cover:read`, `cover:write` and `cover:approve`
  (seeded to `ADMIN` only by default). Run `npm run db:seed --workspace
  @imd-mwo/api` after migrating an existing database.
- Swap-pattern detection is configurable with `SWAP_DETECTION_ENABLED`,
  `SWAP_DETECTION_REQUIRE_SAME_DUTY` and `SWAP_DETECTION_REQUIRE_DIFFERENT_DATES`.
  It is informational and never creates a repayment debt.

The unresolved MWO questions `COVER-010`, `SWAP-009`, `SWAP-010` and `E1`-`E5`
remain unresolved: there is no automatic cover selection, repayment ledger,
compensation or notification. Attendance is not changed by the ledger.

## Attendance in the roster

Attendance is shown inside the roster as a compact badge under the duty code. Duty
codes and approved-leave markers are never replaced or hidden.

- **No badge means not recorded.** A day with no attendance record is `NOT_RECORDED`
  and is never displayed as "Present".
- **Statuses are configurable.** `GET /api/attendance/statuses` returns the active
  catalog (seeded with `present`, `absent`, `leave`). Admins with
  `attendance:manage` can change it.
- **Admin only editing.** Admins with `attendance:write` can record, correct and
  clear attendance from the roster grid, date-wise board or mobile day agenda.
  Employees see recorded badges read-only. Edits save immediately and do not use the
  roster draft flow.
- **Failures are visible.** If attendance cannot load, the roster shows "Attendance
  unavailable" instead of an empty badge layer.
- **Approved leave is separate.** The leave marker from `/api/leave/blocks` stays a
  separate marker beside the attendance badge.

Attendance is not included in duty sheets or the Excel export. See
`docs/decisions/0005-attendance.md`.

## Working rules

- `main` must stay in a working state. Do not push directly to it.
- Use a feature branch and open a pull request.
- Branch names use the track letter and topic, for example `a/roster-api`, `b/roster-grid` and `c/validation`.
- Every pull request needs one review from another track. Rotation: A reviews B, B reviews C, C reviews A.
- Shared contract changes need approval from all three tracks.
- Do not invent operational rules. Use `docs/rules.md` as the single rules register. Check both Status and Authority: `OBSERVED`, `PROPOSED` and `UNRESOLVED` entries are not MWO policy, and a project-level `CONFIRMED` decision is not an MWO confirmation.
- Done means: CI passes, tests pass, docs are updated and the pull request is merged.
