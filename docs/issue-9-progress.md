# Issue #9 — implementation progress and blockers

**Issue:** [#9 Phase 2: Generate duty arrangement sheets and maintain audit history](https://github.com/KrishCodesw/imd-mwo/issues/9)
**PR:** [#37](https://github.com/KrishCodesw/imd-mwo/pull/37)
**Branch:** `c/issue-9-duty-sheets-audit-history`
**Snapshot:** 2026-12-14. This tracks one pull request; update or delete it when #37 merges.

---

## Summary

Backend, contracts and solver are essentially done. The issue cannot close because two acceptance criteria depend on work that does not exist yet, and the UI was never built.

| Item | Value |
|---|---|
| Branch commits | 5 |
| Behind `origin/main` | 10 commits (merge is clean) |
| PR state | Open · `MERGEABLE` · `BLOCKED` · `REVIEW_REQUIRED` |
| PR size | 27 files, +2728 / −32 |
| CI | 4/4 green |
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
| **Endpoints** | submit month · generate · read sheet · print · audit history | 11 unit + 8 integration tests |
| **Roster auditing** | create / update / delete write their audit row in the same transaction | `roster.test.ts` |
| **Permissions** | `sheet:read`, `sheet:generate`, `audit:read` | admin ✓ / employee `403` |
| **Docs** | `docs/rules.md` statuses, `docs/assumptions.md`, `README.md` | committed |
| **Manual run** | full curl path against a real database | 2 rows, 1 warning, 6 audit events, `403`/`404`/`401` correct |

### Test totals

| Check | Result |
|---|---|
| `npm run test:solver` | 84 passed, 6 skipped |
| `npm run test:api` | 82 passed |
| `npm run test:api:integration` | 28 passed across 4 files |
| `npm run lint` (solver, api) | pass |
| `npm run typecheck` (solver, api) | pass |

---

## Partial

| Item | Gap |
|---|---|
| **AC 3 — audit trail** | Roster/submission/sheet done. Leave actors are id-only (no email/role). **Seed silently reverts admin roster edits with no audit row** — CodeRabbit Major, and it contradicts the AC |
| **AC 5 — no silent rule change** | Design guarantees it (skip + warn, never guess), but the 19 remark differences live only in test output — `SHEET-012` says "log every unexplained difference" |
| **Cover rows** | Only `roster_entries.source = cover`. No replaced duty, no "In place of …" |
| **Cancelled rows** | Not possible at all — `CANCELLED_ROWS_UNAVAILABLE` on every generated sheet |
| **AC 4 — export tested** | One fixture (`seed/sample_duty_arrangements.json`, 20 rows), not representative real sheets |

---

## Not started

- **Frontend — 0 lines.** No `/sheets` page, no Generate button, no Print button, no audit view. `apps/web` belongs to Track B
- **Excel export** — no `.xlsx`, no agreed layout
- **Attendance in the sheet** — no attendance model or route exists (`#8`); main's own assumptions now state this
- **Batch grouping** — none

---

## Blockers

### External — not fixed by code in this PR

| Item | Issue | Blocks |
|---|---|---|
| MWO duty rules and data assumptions | **#1** (open) | AC 1 (agreed structure), depth of AC 5 |
| Cover and swap ledger | **#10** (open) | Cancelled rows, cover remarks |
| Attendance | **#8** (open) | Scope line "roster, leave, attendance, cover" |
| Excel import/export | **#16** (open) | AC 4, "format agreed with MWO" |
| Excel layout mapping | Not in `docs/` anywhere | AC 1 and AC 4 |
| MWO answers F1/F2/F3, C1/C2/C4, A1/A6, D1 | `docs/admin-questions.md` | Structure, signature block, duty codes, batches |

### PR-level — all fixable in this branch

| Blocker | Detail |
|---|---|
| **Review** | `REVIEW_REQUIRED`. Only CodeRabbit reviewed. Contracts changed → needs A, B and C |
| **10 CodeRabbit findings** | 1 **Major** (seed reverts roster edits without audit), 9 **Minor** (target filters, location/leave handling, compare keys, synthetic names) |
| **10 commits behind main** | Clean merge, but CI must re-run after updating |
| **`Closes #9` is too strong** | Would auto-close an issue with AC 1 and AC 4 unmet |
| **`prisma:migrate:resolve` hack** | Still in `services/api/package.json` |

---

## Acceptance criteria status

| AC | Status | Why |
|---|---|---|
| Generated output matches the **agreed** MWO sheet structure | ❌ Blocked | Structure not agreed; output matches the derived contract only |
| Data in the output matches approved system records | ✅ Met | Precedence tested, golden compare, manual run matched |
| Amendments have an audit trail | ⚠️ Partial | Seed rewrite gap, leave actors id-only |
| Export tested against representative source sheets | ❌ Partial | One seed fixture, no real Excel sheets |
| No existing Excel business rule silently changed | ✅ By design | Unknown values skipped + warned; unverifiable until #16 |

---

## Next steps

1. Fix the CodeRabbit **Major** — add a permissions-only seed (`db:seed:auth`) so re-seeding never reverts admin roster edits without an audit event
2. Triage the 9 **Minors** — `audit.ts` target filters, `sheets.ts` location/consistency, `sheet-compare.ts` keys and `ignore`
3. Merge `origin/main` (clean) and re-run CI
4. Change `Closes #9` to `Refs #9`
5. Open two follow-ups:
   - Excel export and agreed MWO format (blocked by #1 and #16)
   - Track B admin sheet UI — Generate, Print/Save-as-PDF, audit history
6. Request reviews from Bhummi (B) and Krish (A); contracts need all three
7. Team decision: close #9 as partially delivered with follow-ups linked, or keep it open until #1 and #10 land
