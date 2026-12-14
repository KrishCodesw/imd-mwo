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
- Attendance is not implemented. The current API has no attendance model, routes
  or permissions, and `docs/contracts/attendance.schema.json` is a draft. The web
  app therefore renders no attendance controls or badges instead of inventing
  values such as "Present".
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
- `GET /api/leave/blocks?month=YYYY-MM` returns APPROVED leave only as `{staff_id, date, leave_type, vacated_duty, vacated_entry_id, location}` for consumption by the Track C solver. SUBMITTED leave is excluded.

