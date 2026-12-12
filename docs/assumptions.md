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
