# Implementation assumptions

`docs/rules.md` is the single register for MWO observations, project decisions, proposed safeguards and unresolved operational rules. Do not keep a second copy of MWO duty, staffing, leave, batch or approval rules in this file.

This file records only implementation details that help explain current code. These details are not MWO service policy. Check `docs/rules.md` before using any value in roster generation, validation or publication.

## Draft data model

The earlier schema draft assumed at most one duty and one leave record per staff member per date. It also assumed that leave on a non-duty day has no vacated duty, and that cover is created only after admin approval. These are provisional schema assumptions, not MWO rules. The one-duty limit remains unresolved in `DUTY-009`; the one-leave-record limit remains unresolved in `LEAVE-014`. Do not add either limit to live validation until MWO confirms it.

Seed IDs that use normalised staff names are for repeatable development fixtures only. Do not use a person's name as the production staff ID. See `STAFF-004` in `docs/rules.md`.

## Authentication and authorization assumptions

Used in `services/api/src/auth`. Every value is configuration; none is a confirmed MWO
rule or policy. See decision [0003](decisions/0003-authentication-and-sessions.md).

- The administrator role is `ADMIN` and the employee role is `EMPLOYEE`. Employee
  accounts may be linked to one staff record through `User.staffId`.
- Access tokens last 15 minutes by default. Refresh sessions last 30 days by default.
  Both are environment variables.
- An employee may read the monthly roster and their own linked staff roster. Roster
  writes are admin-only. This is an initial access model, not an approved MWO policy.
- There is no public registration and no magic-link login in this phase. Accounts are
  seeded from environment variables.
- Passwords are hashed with Node `scrypt`; production requires at least `N=32768`.
  There is no confirmed MWO password policy yet.
- Login is rate limited per client address. The default is a technical protection, not
  a confirmed operational limit.
- The refresh cookie is `HttpOnly`, `SameSite=Lax`, scoped to `/api/auth`, and `Secure`
  in production. Cross-site frontend deployment would require revisiting `SameSite`
  and the origin allow list.
- Standard JWT issuer/audience names (`mwo-api`, `mwo-web`) are placeholders until the
  deployment names are confirmed.

## Frontend authentication assumptions

Used in `apps/web/src/lib/auth`. These describe the client behaviour, not an MWO policy.

- The access token is held in module memory and is never written to `localStorage` or
  `sessionStorage`. A reload restores the session with the refresh cookie.
- One `401` from an authenticated request triggers a single refresh and a retry. A
  failed refresh clears the in-memory session and returns the browser to `/login`.
- `/roster` and `/account` are gated in the client. Server-side rendering does not
  enforce authentication because the access token is not available to the server.
- The UI hides roster write controls unless the user has `roster:write`. The API
  remains the authority and enforces the same permission.
- Roster drafts are loaded from `localStorage` only for users with `roster:write`.
  The edit toggle, template picker, draft bar, cell editing and edit/undo shortcuts
  are absent for read-only users, and staged drafts from an earlier admin session
  are never displayed to them.
- Frontend and API are expected to be same-site so the `SameSite=Lax` refresh cookie
  is sent. A cross-site deployment needs a different cookie and CORS policy.
- There is no public registration, password reset or multi-factor login in this phase.

## Frontend leave and attendance assumptions

Used in `apps/web/src/lib/leave` and the leave screens. These describe the client
behaviour and current API limits, not MWO policy. Check `docs/rules.md` before
treating any displayed value as policy.

- The leave calendar reads `GET /api/leave`, `GET /api/leave/types` and
  `GET /api/leave/blocks`. It never falls back to mock data. Type and status
  filters are applied in the browser because the current API has no type filter.
- Leave requests are single-date only. The end-date control is fixed to the start
  date until Track A adds `end_date` to the API and the leave contract is updated
  with approval from all three tracks.
- The request form creates a draft (`POST /api/leave`) and then submits it
  (`POST /api/leave/:id/submit`). If submit fails after create, the request stays
  a draft with a retry action, so the user does not create duplicates.
- Leave history is scoped to the signed-in user's linked staff record. An account
  without a linked staff record cannot create or list leave; it is not shown
  another user's requests.
- Approval and rejection use the existing endpoints. Rejection accepts no reason
  body in the current API, so the UI does not collect one. `INVALID_TRANSITION`
  and `AMBIGUOUS_VACATED_DUTY` are surfaced to the admin.
- Approval never changes a roster entry in the frontend. The roster shows approved
  leave from `GET /api/leave/blocks` as a marker beside the duty code; duty codes
  are never replaced or hidden and leave reasons are never shown on the roster.
  Pending leave is excluded from the roster overlay.
- A leave response includes `staff_name` but not designation, so the leave detail
  view omits designation until the API provides it.
- Attendance statuses come from `GET /api/attendance/statuses` and are rendered by
  label. A missing attendance record is `NOT_RECORDED`: no badge is shown and it is
  never converted to "Present". Duty codes are never replaced or hidden, and
  approved leave stays a separate marker.
- Attendance is fetched per month with `GET /api/attendance?month=YYYY-MM`. A failed
  fetch shows "Attendance unavailable" instead of an empty badge layer. A failed
  status catalog fetch disables admin recording and shows a notice.
- Attendance edits are immediate and admin-only (`attendance:write`). They are
  independent of the roster draft/undo flow and never change roster entries.
- Attendance is not shown on duty sheets or in the Excel export (decision 0004).
- The admin staff filter for the leave calendar is not implemented because there
  is no `GET /api/staff` list endpoint. The calendar filters by leave type and
  status only.

## Solver proof of concept assumptions

The solver is a technical proof of concept. The current model does not establish MWO policy.

- Minimum staffing is caller-supplied configuration. A value of one person per group in a test is example data only.
- The optional `restAfterNight` check is off by default. It is not a complete rest rule.
- The model supports the shifts supplied by the caller. The current proof of concept covers M/E/N for two days only.
- The current model does not implement the approved designation-to-duty matrix, batch cycle, Juhu duties, swaps, a repayment ledger or a fairness objective.
- Do not enable automatic generation or cover from the proof of concept. See sections 18 and 22 of `docs/rules.md`.

## Validation rules

The four validation rules in `solver/src/validation.ts` are treated as confirmed-for-now operational rules for Issue #6. They are enabled by default but configurable, so they can be changed or disabled if MWO proposes changes later.

| Rule | rules.md ID | Default | Configurable via |
|------|-------------|---------|------------------|
| Duplicate duty (one duty per staff per date+location) | DUTY-009 | Enabled | `ValidationConfig.duplicateDuty.enabled` |
| Minimum staffing (shift + group headcount) | STAFFING-007 | Enabled | `ValidationConfig.minStaffing` |
| Rest period (minimum hours between duties) | REST-008 | Enabled | `ValidationConfig.restPeriod.enabled` / `minHours` |
| Designation eligibility (duty + location) | ELIG-005 | Enabled | `ValidationConfig.designationEligibility` |

No thresholds are hard-coded: minimum staffing numbers, rest hours, and eligibility matrices come from `ValidationConfig` passed to `validateRoster`. Rules that need configuration but have none return `STAFFING_RULE_NOT_CONFIGURED`, `NOT_EVALUATED`, or `NEEDS_ADMIN_REVIEW` instead of failing, per CORE-006, STAFFING-005 and REST-004 in `docs/rules.md`.

These are implementation assumptions, not confirmed MWO policy. Check `docs/rules.md` before using any value in live roster validation.

## Attendance assumptions

Used in `services/api/src/attendance.ts` and `apps/web/src/lib/attendance`. None of
these is a confirmed MWO rule or policy. See `docs/rules.md` section 11, open
questions D1 and D6, and [decision 0005](decisions/0005-attendance.md).

- The `attendance_statuses` table is the status catalog. `present`, `absent` and
  `leave` are seeded as `is_sample = true` and can be relabelled, reordered,
  deactivated or extended by an admin with `attendance:manage`. No attendance
  records are seeded.
- `NOT_RECORDED` is virtual: it is the absence of a row in `attendance_records` and
  is never stored or returned.
- One record per staff member and date (`@@unique([staffId, date])`). The roster
  shows that record under every duty entry for the same staff member and date while
  `DUTY-009` is unresolved.
- Administrators write attendance (`attendance:write`); employees are read-only
  (`attendance:read`). This is an engineering default until MWO answers `ATT-009`.
- Recording, correcting and clearing write audit rows (`ATTENDANCE_RECORDED`,
  `ATTENDANCE_UPDATED`, `ATTENDANCE_CLEARED`) with target type
  `attendance_record`.
- Attendance is separate from approved leave and from roster entries. It does not
  appear in duty sheets or the Excel export.
- `DELETE /api/attendance/:staffId/:date` is idempotent and returns `204` even when
  no record exists, without writing an audit row.
- `docs/contracts/v1/attendance.schema.json` is the breaking v1 contract for the
  record shape; it still needs approval from all three tracks.

## Leave data model assumptions

Used in `services/api/src/leave.ts`. Every value is configuration or implementation detail; none is a confirmed MWO rule or policy. See `docs/rules.md` section 10 and open questions D1, D2, D4.

- Leave requests use a **single date** (matching `docs/contracts/leave.schema.json` v0). Multi-day date ranges are deferred to a future contract v1 change requiring Track A+B+C approval.
- The five leave types observed in sample sheets (`Casual Leave`, `Earned Leave`, `Paternity Leave`, `Restricted Holiday`, `Compensatory Leave`) are seeded as `isSample = true` in the `leave_types` table. `CH` is excluded (unresolved in D1). Leave types are configured in the database, not hardcoded in code.
- The default leave approver is the `ADMIN` role (via `LEAVE_APPROVE` permission). This is an engineering default subject to change when MWO answers D2 ("Who approves each leave type?").
- Employees can create/submit/cancel their own leave requests only (scoped to their linked `staffId`). They cannot approve or reject any leave.
- Only **APPROVED** leave blocks an assignment. SUBMITTED (pending) leave does not remove the assigned duty (LEAVE-005, LEAVE-006).
- On approval, `vacated_duty` is set to the duty code of the roster entry for that staff+date (if exactly one exists). If none exist, `vacated_duty` is null. If multiple exist, approval returns `400 AMBIGUOUS_VACATED_DUTY` and requires manual admin resolution (DUTY-009 unresolved). The original roster entry is **not** deleted (LEAVE-006).
- On cancellation of APPROVED leave, the duty is **not** auto-restored. The admin must restore it separately via the roster entry API (LEAVE-010).
- Leave balances are stored in a read-only, admin-settable `leave_balances` table. Leave transitions never modify balances. Automatic balance calculation is disabled per §22.2 (D4 unresolved).
- Every status transition writes a `LeaveDecision` audit row (`from_status`, `to_status`, `decided_by`, `decided_at`, `reason`).
- `GET /api/leave/blocks?month=YYYY-MM` returns APPROVED leave only as `{staff_id, date, type, vacated_duty}`. SUBMITTED leave is excluded. The endpoint does not return a location, so the sheet generator reads the roster entries directly instead of using it.

## Duty arrangement sheet assumptions

Used in `solver/src/sheet.ts`, `solver/src/sheet-html.ts`, `services/api/src/sheets.ts` and `services/api/src/audit.ts`. None of these is a confirmed MWO rule.

- **Row precedence.** For one staff member on one duty date, an APPROVED leave record replaces the roster row and the leave type is added. The duty code is copied from the roster entry, because the sample sheets keep the duty next to the leave type. A roster entry with source `cover` becomes a `cover` row. Every other entry becomes a `roster` row. This precedence is a project decision, not an MWO rule.
- **Leave never deletes the duty.** Leave approval keeps the roster entry (`LEAVE-006`), so a generated sheet shows one leave row where the sample sheet shows a leave row, not two rows.
- **Unlinked sample remarks are not reproduced.** The remarks "Approved" and "As per roster" are source artefacts. The generated sheet leaves `remark` empty for roster and leave rows, rather than inventing wording (`SHEET-009`, `SHEET-012`). The `In place of …` and `Cancelled` remarks are written only from approved ledger records (decision 0006).
- **Cancelled rows come from the ledger.** Approved cancellation and cover/swap
  changes supply `cancelledRows` and `coverLinks` to the sheet builder. A
  cancelled row keeps its original staff, duty, location and date and has the
  remark `Cancelled`. When no ledger data is supplied at all, the builder still
  reports `CANCELLED_ROWS_UNAVAILABLE` instead of guessing.
- **Cover remarks come from the ledger.** An approved cover link supplies the
  replaced duty, date and reason, rendered as
  `In place of <duty> of <dd-mm-yyyy> — <reason>`. A cover row without a link
  reports `COVER_REMARKS_UNAVAILABLE` when ledger links were supplied, and the
  builder keeps the blanket warning when no cover-link data was supplied at all.
- **The sheet contract is not widened.** `duty`, `designation` and `leave_type` keep the values in `docs/contracts/duty-arrangement-sheet.schema.json`. A value outside those lists is skipped and reported (`DUTY_CODE_NOT_IN_CONTRACT`, `LEAVE_TYPE_NOT_IN_CONTRACT`, `UNKNOWN_DESIGNATION`). Confirm the value with MWO (`C1`, `C4`, `D1`) before changing the contract.
- **Approved leave with no roster entry is reported, not placed.** The location is unknown, so the row is not emitted (`LEAVE_ROW_WITHOUT_ROSTER_ENTRY`).
- **One sheet covers the duty dates the caller selects.** The caller supplies `sheet_date` and, optionally, `dates`. There is no confirmed rule for how far ahead a sheet is made (`F1`), so nothing is enforced and no default range beyond the roster month is assumed.
- **Rules version is a document label.** `source.rules_version` is the rules register the data model follows, `docs/rules.md` working baseline 1.0. `source.roster_version` is `null` until a roster version model exists (`DATA-005`, `SHEET-011`).
- **Roster submission is the approval event.** `POST /api/rosters/:month/submissions` validates the month with the same rules as a roster write, then records the submitting admin, the time and the entry count. It does not rewrite the roster, because the entries are already live (`CORE-003`).
- **The audit history is append-only.** A database trigger rejects `UPDATE` and `DELETE` on `audit_events`. Leave history stays in `leave_decisions` and is read into the same list with `source: "leave_decision"`, so leave events are not duplicated.
- **Printing is browser print.** `GET /api/sheets/:id/print` returns one self-contained HTML page. The browser prints it or saves it as PDF, so there is no server-side PDF dependency. The page carries no "For Head" signature block, because the signing authority and issue process are unconfirmed (`CORE-008`, `SHEET-013`, `SHEET-015`, `F2`, `F3`).
- **The printable page is opened through a fetched blob.** The print route requires the bearer token, so the frontend cannot use a plain new-tab link. It fetches the HTML with the token and opens a local object URL. Losing the token lifetime does not expose the document, because the URL is revoked after the browser has loaded it.
- **Excel export mirrors the roster, one worksheet per location.** `GET /api/rosters/:month/export.xlsx` reuses the roster query and ordering. Each worksheet is a staff × day grid: one row per staff member in that location, one column per day of the month, and the duty code copied verbatim. A day with no entry is left blank rather than filled with `-` or `OFF`, because both are confirmed duty codes (`A4`). The export carries no leave type, `kind` or remark: it is the roster, not the sheet (`SHEET-014`, decision 0004).
- **Repeated duties are joined, not dropped.** `roster_entries` has no unique constraint on staff + date + location. If two duties exist for the same cell, the export writes them joined with ` / ` so a recorded duty is never lost.
- **The duty sheet screen is administrative.** The `/sheets` page and its navigation link are shown to the `ADMIN` role only. The API still enforces `sheet:read`, `sheet:generate`, `audit:read` and `roster:write`, so a missing local permission surfaces as a `403` in the screen instead of a hidden button (`decision 0004`).
- **Batch grouping is not modelled.** Sheets and the Excel export cover a month, optionally narrowed by location or duty dates. There is no batch entity or batch filter (`A1`, `A6` stay `UNRESOLVED`; decision 0004).
- **The sample data does not pass its own duplicate-duty rule.** Loading `seed/sample_duty_arrangements.json` gives staff `avinash-sarvekar` two duties on 2026-10-30 at MWO (`N` and `M`), so `validateRoster` returns `DUPLICATE_DUTY` for month 2026-10 and any roster write for that month is rejected until an admin resolves it. This is source data, not an MWO rule.

## Cover, swap and cancellation ledger assumptions

Used in `services/api/src/duty-changes.ts`, `services/api/src/duty-changes-rules.ts`
and `apps/web/src/lib/ledger`. None of these is a confirmed MWO rule or policy.
See `docs/rules.md` section 13, open questions `E1`-`E5`, and
[decision 0006](decisions/0006-cover-swap-ledger.md).

- **Proposals never touch the live roster.** A `DutyChange` starts as `proposed`.
  Only explicit admin approval (`cover:approve`) updates `roster_entries`, inside
  one transaction. Rejection and cancellation of a proposal leave the roster
  unchanged.
- **Approval is guarded.** Before writing, approval re-reads the original roster
  entry, rejects a changed or already cancelled entry (`409`), checks the covering
  staff member is active, has no approved leave on the date and no existing
  non-cancelled assignment at that date and location, rejects another open change
  on the same duty or covering slot (`409 DUTY_CHANGE_CONFLICT`), and runs the
  configured roster validation. Unresolved validation rules are not treated as
  failures; only `FAIL` results block approval.
- **Cover and swap write two roster facts.** The vacated entry stays in the table
  with `source = cancelled` for traceability, and a new entry with
  `source = cover` is created for the covering staff member. Swap legs are
  reciprocal: each staff member covers the other's duty. Cancellation changes
  the vacated entry to `source = cancelled` and creates no cover entry.
- **Cancelling an approved change reverts the live entries.** The original entry
  returns to its recorded `originalSource` and the cover entry is deleted. The
  ledger record and every decision stay in history.
- **Permissions are admin-only by default.** `cover:read`, `cover:write` and
  `cover:approve` are granted to the seeded `ADMIN` role only. This is an
  engineering default until MWO answers `E5`/`SWAP-009`.
- **Swap detection is informational and configurable.** Reciprocal approved
  covers are reported as a detected swap pattern. The default requires the same
  duty and different dates; all three switches are environment variables
  (`SWAP_DETECTION_ENABLED`, `SWAP_DETECTION_REQUIRE_SAME_DUTY`,
  `SWAP_DETECTION_REQUIRE_DIFFERENT_DATES`). It never creates a debt or repayment
  (`E3`, `SWAP-010`).
- **Attendance is not part of the ledger.** Approving or cancelling a change does
  not create, change or clear attendance records.
- **A single `leave_request_id` link is optional.** A cover proposal may point at
  a leave request for context, but approving the cover does not approve or cancel
  the leave, and approving leave does not create a cover proposal (`D5`).

## Database setup and deployment

- **Permissions are database rows.** `services/api/src/auth/rbac.ts` holds the source list, and `db:seed` copies it into `permissions` and `role_permissions`. A migration does not grant a new permission to an existing database, so a branch that adds one must be followed by `npm run db:seed --workspace @imd-mwo/api`. Until then the new route answers `403 FORBIDDEN`, which is indistinguishable from an ordinary access denial.
- **`db:seed` is idempotent but not read-only.** It upserts staff, sample roster entries and leave types by deterministic key, resets the seeded account passwords from `.env`, and deletes `role_permissions` rows that the current register no longer grants.
- **The append-only trigger is a guard rail, not a vault.** `audit_events` rejects `UPDATE` and `DELETE` for normal SQL through the `audit_events_append_only` trigger. The table owner can still disable it with `ALTER TABLE ... DISABLE TRIGGER`. A production guarantee needs the API to connect as a role without `UPDATE` or `DELETE` on `audit_events`, or an external append-only store (`DATA-004`, `DATA-008`).

