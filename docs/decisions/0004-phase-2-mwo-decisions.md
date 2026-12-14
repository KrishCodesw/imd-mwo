# 0004: Phase 2 sheet, Excel and frontend decisions

Status: accepted
Date: 2026-12-14
Decided by: project maintainer

## Context

Issue #9 asked for duty arrangement sheets with an append-only audit history. The
first implementation matched a derived contract but left three questions open:

1. Whether sheets would be generated per batch (`A1`, `A6`).
2. What Excel layout "agreed with MWO" meant, which held back AC 1 and AC 4.
3. Whether `docs/rules.md` was still a proposal that MWO had to confirm before the
   sheet could be treated as the operational baseline.

The maintainer has now answered all three while testing the branch, and asked for the
administrative frontend so the sheet can actually be generated, viewed and exported.

## Decision

### 1. No batch grouping

Batch grouping is dropped from Phase 2. Sheets and the Excel export cover a month,
optionally narrowed to a location or a list of duty dates. There is no batch entity,
no batch column and no batch filter. `A1` and `A6` stay `UNRESOLVED` in
`docs/rules.md`, because MWO has still not defined what a batch is; the decision is
that this phase does not model one.

### 2. Excel output mirrors the roster

"Output the roster into Excel" is read literally. The workbook mirrors the on-screen
roster grid:

- one worksheet per duty location (`MWO`, `Juhu`), in that order;
- one row per staff member, ordered by name;
- one column per day of the month, headed `01 Thu`;
- each cell holds the duty code recorded in `roster_entries`, copied verbatim;
- a day with no entry stays blank.

Blank is not rendered as `-` or `OFF`. Those are confirmed duty codes with their own
meaning (`A4`), so using one for "no record" would silently change the roster.

The export is the roster, not the duty arrangement sheet: it carries no leave type,
no `kind` and no remark. Leave belongs to the sheet view.

### 3. `docs/rules.md` is the Phase 2 baseline

The register is accepted as the baseline the sheet is built against. This is a
decision about the project, not an MWO confirmation of every row:

- rows marked `UNRESOLVED` stay `UNRESOLVED`;
- no leave type, duty code, rest rule or staffing threshold is invented;
- when a rule is unresolved, the sheet omits the affected value and reports a warning
  rather than guessing (`CORE-006`).

### 4. The administrative sheet screen is built now

`apps/web` gains a "Duty sheets" screen for administrators: pick a month, submit the
roster month, generate a sheet, read the rows and warnings, open the printable page,
export the roster to Excel and read the month's audit history.

`apps/web` is Track B's folder (`docs/team-ownership.md`), so this is an explicit
cross-track exception for Issue #9. The maintainer asked for the screen in the same
branch; it is declared in the pull request so Track B reviews it.

### 5. Known gaps stay gaps

- **Cancelled rows and cover remarks** need the cover and swap ledger (Issue #10).
  Every generated sheet keeps reporting `CANCELLED_ROWS_UNAVAILABLE` and
  `COVER_REMARKS_UNAVAILABLE`.
- **Attendance is not implemented.** `docs/contracts/attendance.schema.json` is a draft
  contract; there is no attendance model or route. The sheet has no attendance column
  and does not claim one.

Neither gap blocks Phase 2: the sheet is incomplete in a way it declares, not wrong.

## Consequences

- `SHEET-014` moves to `IMPLEMENTED` for printable output and Excel export. There is
  still no server-side PDF; the browser prints or saves as a PDF.
- `GET /api/rosters/:month/export.xlsx` is a Track A endpoint that reuses the roster
  query and ordering, so the file cannot drift from the screen.
- The frontend opens the printable page from a fetched blob, because the print route
  requires a bearer token that a plain new-tab link cannot send.
- The signed sheet, formal issue process and distribution remain open (`SHEET-013`,
  `SHEET-015`, `F2`, `F3`).
