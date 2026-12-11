# Assumptions

Anything we build on a guess goes here until it is confirmed and moved to `rules.md`.

- Abbreviations in the sheets: Mau.Vi.A and Mau.Vi.B are Meteorologist-A and Meteorologist-B; Scientific Assistant (SA); MTS is Multi-Tasking Staff. These are readings of the Hindi abbreviations, not confirmed.
- M, E, N are Morning, Evening, Night. MJ and EJ are Morning and Evening at Juhu.
- The sheets are amendments to a base roster, issued ahead of the duty date, so one date can appear on two sheets.
- Red rows on a sheet are approved leave; the other rows are cover or swaps.

## Schema draft assumptions

Used in `docs/schema/schema.draft.sql`. Replace with confirmed answers from `docs/admin-questions.md`.

- A batch is a group of staff sharing the roster cycle with a start offset (question A1).
- The roster cycle is stored as text per day, so "M/N" is kept as written until its meaning is known (A3).
- Duty codes are M, E, N, "-", OFF, MJ, EJ and D1. D1's meaning is unknown (C1).
- Only the five leave types seen on the sheets (CL, EL, PL, RH, C-off) are seeded (D1).
- A person has at most one duty and at most one leave record per date.
- A leave on a rest day records no vacated duty.
- Cover is created only after the admin approves it.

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
- Frontend and API are expected to be same-site so the `SameSite=Lax` refresh cookie
  is sent. A cross-site deployment needs a different cookie and CORS policy.
- There is no public registration, password reset or multi-factor login in this phase.

## Solver proof of concept assumptions

Used in `solver/src/roster-model.ts`. Every one of these is configuration, never a
hard-coded rule. See decision [0002](decisions/0002-solver-package.md).

- Minimum staffing is supplied per shift and group. The proof of concept uses 1 of each
  group per shift only as an example value (question 3).
- `rest_after_night` is off by default. When on, a night duty blocks the next day's
  morning duty (question 4).
- Cover stays inside a group: a Meteorologist is not proposed for a Support duty
  (question 5).
- Only the MWO shifts M, E and N are modelled. Juhu codes and D1 are out of scope
  (question 6).
- Seed person ids are derived from the name (`aarti-thakur`). The database primary key
  is Track A's; this id only has to be stable between runs.
