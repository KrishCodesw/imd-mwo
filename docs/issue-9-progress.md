# Issue #9 — implementation progress and blockers

**Issue:** [#9 Phase 2: Generate duty arrangement sheets and maintain audit history](https://github.com/KrishCodesw/imd-mwo/issues/9)
**PR:** [#37](https://github.com/KrishCodesw/imd-mwo/pull/37)
**Branch:** `c/issue-9-duty-sheets-audit-history`
**Snapshot:** 2026-12-14. This tracks one pull request; update or delete it when #37 merges.

---

## Summary

The three questions that held this issue back are answered (decision 0004):

- batch grouping is dropped, not deferred to a model;
- Excel output mirrors the roster grid, one worksheet per location;
- `docs/rules.md` is the Phase 2 baseline, with its `UNRESOLVED` rows left unresolved.

With those settled, the issue is feature-complete for its narrowed scope: the API, the
printable output, the Excel export and the administrative screen all exist.

| Item | Value |
|---|---|
| Branch commits | 11 ahead of `origin/main` |
| Behind `origin/main` | merged at `b39c21e` (clean, includes the #8 leave work) |
| PR state | Open · `MERGEABLE` · `BLOCKED` · `REVIEW_REQUIRED` |
| Human review | None yet (CodeRabbit only) |

---

## Done

| Area | What exists | Evidence |
|---|---|---|
| **Sheet builder** | `solver/src/sheet.ts` — rows from roster + approved leave, leave replaces the roster row, `cover` source preserved, unknown code/type/designation skipped + warned | 25 solver tests |
| **Printable output** | `solver/src/sheet-html.ts` — self-contained HTML, print CSS, no signature block | `sheet-html.test.ts`, manual check |
| **Golden compare** | `solver/src/sheet-compare.ts` — hard vs soft differences | 0 hard diffs, 19 remark diffs on the seed fixture |
| **Contracts** | `sheet-document.schema.json`, `audit-event.schema.json` + examples | CI "JSON validation" + contracts tests |
| **Audit storage** | `audit_events` + `generated_sheets`, append-only trigger | DELETE/UPDATE rejected, proven by integration test |
| **Endpoints** | submit month · generate · read sheet · print · audit history | unit + integration tests |
| **Excel export** | `GET /api/rosters/:month/export.xlsx` — one worksheet per location, staff × day grid, duty codes verbatim, blank for no entry | `excel.test.ts` + integration round-trip |
| **Roster auditing** | create / update / delete write their audit row in the same transaction | `roster.test.ts` |
| **Permissions** | `sheet:read`, `sheet:generate`, `audit:read` | admin ✓ / employee `403` |
| **Admin screen** | `/sheets` — month picker, submit month, generate, rows + warnings, print, Excel export, audit history | `duty-sheet-workspace.test.tsx` |
| **Roster export button** | Desktop toolbar and mobile controls, available to read-only users | `roster-workspace.test.tsx` |
| **Docs** | `docs/rules.md` statuses, `docs/assumptions.md`, `docs/decisions/0004-…`, `README.md` | committed |
| **Manual run** | full curl path against a real database | rows, warnings, audit events, `403`/`404`/`401` correct |

### Test totals

| Check | Result |
|---|---|
| `npm run test:solver` | 84 passed, 6 skipped |
| `npm run test:api` | 90 passed |
| `npm run test:api:integration` | 30 passed across 4 files |
| `npm run test:web` | 134 passed across 18 files |
| `npm run lint` (web, solver, api) | pass |
| `npm run typecheck` (web, solver, api) | pass |

---

## Partial

| Item | Gap |
|---|---|
| **AC 3 — audit trail** | Roster/submission/sheet done. Leave actors are id-only (no email/role). **Seed silently reverts admin roster edits with no audit row** — CodeRabbit Major, and it contradicts the AC |
| **AC 5 — no silent rule change** | Design guarantees it (skip + warn, never guess), but the 19 remark differences live only in test output — `SHEET-012` says "log every unexplained difference" |
| **Cover rows** | Only `roster_entries.source = cover`. No replaced duty, no "In place of …" |
| **Cancelled rows** | Not possible at all — `CANCELLED_ROWS_UNAVAILABLE` on every generated sheet |
| **AC 4 — export tested** | Excel export is exercised against the seed fixture, not against representative real MWO sheets |

---

## Not started

- **Attendance in the sheet** — there is no attendance model or route; `docs/contracts/attendance.schema.json` is still a draft contract. The sheet has no attendance column and does not claim one
- **Signed sheet and formal issue** — no signature block, no issue process (`SHEET-013`, `SHEET-015`, `F2`, `F3`)

---

## Blockers

There is **no external blocker** for this issue's narrowed scope. The remaining gaps are
either warned about or belong to another issue.

### Tracked gaps — not blockers

| Item | Issue | Effect |
|---|---|---|
| Cover and swap ledger | **#10** (open) | 1 cancelled row and cover remarks missing; both reported by warning |
| Attendance | No issue open; contract only | Sheet ships without attendance and does not claim it |
| Excel import of real sheets | **#16** (open) | AC 4 verified against fixture data only |
| MWO answers for signed issue | `docs/admin-questions.md` | No signature block; deliberately omitted |

### PR-level — all fixable in this branch

| Blocker | Detail |
|---|---|
| **Review** | `REVIEW_REQUIRED`. Only CodeRabbit reviewed. Contracts changed → needs A, B and C. The PR now also touches `apps/web`, so it needs Track B |
| **10 CodeRabbit findings** | 1 **Major** (seed reverts roster edits without audit), 9 **Minor** (target filters, location/leave handling, compare keys, synthetic names) |
| **`Closes #9` is too strong** | AC 1 stays partially met: the sheet layout is the derived contract, and only the Excel layout was agreed |
| **`prisma:migrate:resolve` hack** | Still in `services/api/package.json` |

---

## Acceptance criteria status

| AC | Status | Why |
|---|---|---|
| Generated output matches the **agreed** MWO sheet structure | ⚠️ Partial | Excel layout agreed (roster grid, per location). The printed sheet layout and signing block are still unconfirmed |
| Data in the output matches approved system records | ✅ Met | Precedence tested, golden compare, manual run matched |
| Amendments have an audit trail | ⚠️ Partial | Seed rewrite gap, leave actors id-only |
| Export tested against representative source sheets | ⚠️ Partial | Excel export round-trips against the seed fixture; real sheets blocked by #16 |
| No existing Excel business rule silently changed | ✅ By design | Unknown values skipped + warned; unverifiable until #16 |

---

## Next steps

1. Fix the CodeRabbit **Major** — add a permissions-only seed (`db:seed:auth`) so re-seeding never reverts admin roster edits without an audit event
2. Triage the 9 **Minors** — `audit.ts` target filters, `sheets.ts` location/consistency, `sheet-compare.ts` keys and `ignore`
3. Drop `prisma:migrate:resolve` from `services/api/package.json`
4. Re-run CI on the merged branch
5. Change `Closes #9` to `Refs #9` and declare the cross-track scope (A + B + C) in the PR body
6. Request reviews from Bhummi (B) and Krish (A); contracts need all three
7. When #10 lands, store the replaced duty so `COVER_REMARKS_UNAVAILABLE` and `CANCELLED_ROWS_UNAVAILABLE` can be removed
