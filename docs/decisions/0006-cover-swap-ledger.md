# 0006: Cover, swap and cancellation ledger

Status: accepted
Date: 2026-12-20
Decided by: project maintainer

## Context

Issue #10 asks for a cover and swap ledger with an approval trail. The rules
register leaves the cover-selection policy (`COVER-010`) and the swap and
repayment questions (`SWAP-009`, `SWAP-010`, `E1`-`E5`) unresolved. The system
must record and apply admin decisions without inventing MWO policy.

## Decision

### 1. Ledger model

The API stores one `DutyChange` record per proposal, with one or two `DutyChangeLeg`
rows and an append-only `DutyChangeDecision` history:

- `kind`: `cover`, `swap` or `cancellation`;
- `status`: `proposed`, `approved`, `rejected` or `cancelled`;
- each leg records the vacated staff member, date, location and duty, the
  covering staff member and duty (for cover and swap), and the roster entry IDs
  that were cancelled and created on approval.

A proposal never changes the live roster. Only `POST /api/duty-changes/:id/approve`
does, in one transaction. Approval re-checks the original entry, the covering
staff member's active status, approved leave and existing assignments, and runs
the configured roster validation before writing. A conflicting or stale proposal
is rejected with `409` and nothing is changed.

Cancelling an approved change reverts the live entries in one transaction and
keeps the full decision history. Corrections are new history, not erased rows
(`SWAP-008`).

### 2. Cancellation kind

`CANCELLATION` is a ledger kind with one leg and no covering staff member. It
closes the `CANCELLED_ROWS_UNAVAILABLE` gap without inventing a duty code.

### 3. Permissions and approval

The permissions are `cover:read`, `cover:write` and `cover:approve`. The seeded
`ADMIN` role receives all three; `EMPLOYEE` receives none. This is an engineering
default until MWO answers `E5` and `SWAP-009`. The web screen `/ledger` is
administrative, like `/sheets`.

### 4. Roster and sheet integration

- An approved cover or swap marks the original roster entry `source = cancelled`
  and creates a new entry with `source = cover`.
- Roster reads, validation, Excel export and sheet generation exclude `cancelled`
  entries and block direct edits to them (`409 ROSTER_ENTRY_CANCELLED`).
- Duty sheets show approved cover rows with the remark
  `In place of <duty> of <dd-mm-yyyy> — <reason>` and approved cancellation rows
  with the remark `Cancelled`. The blanket warnings are only emitted when ledger
  data is not supplied.

### 5. Swap detection

Approved reciprocal covers (`A` covered `B` and `B` covered `A`) are reported as
a detected swap pattern. By default the duties must match and the dates must
differ. This is configurable with `SWAP_DETECTION_ENABLED`,
`SWAP_DETECTION_REQUIRE_SAME_DUTY` and `SWAP_DETECTION_REQUIRE_DIFFERENT_DATES`.
Detection is informational; it never creates a repayment debt (`E3`, `SWAP-010`).

### 6. Cross-track scope

The branch changes `services/api`, `solver` and `apps/web`. The `/ledger` screen
is a Track B area built in this Track A branch with the maintainer's explicit
approval. Contract changes in `docs/contracts` need review from all three tracks.

## Consequences

- Cover, swap and cancellation changes are traceable from proposal to decision
  and linked to the affected roster entries.
- `COVER-010`, `SWAP-009`, `SWAP-010` and `E1`-`E5` remain unresolved. No
  repayment, compensation, notification or automatic cover selection is added.
- Attendance is not changed by the ledger.
- `docs/contracts/duty-change.schema.json` is a draft v0 contract pending
  approval from Tracks A, B and C.
