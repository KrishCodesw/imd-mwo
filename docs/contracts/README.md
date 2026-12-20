# Contracts

Formats shared between tracks. All of these are **draft v0** and need approval from
Tracks A, B and C before they are treated as stable.

| Contract | Between | File | Example |
|---|---|---|---|
| Staff seed | A to C | `staff.schema.json` | `examples/staff.json` |
| Auth session | A to B | `auth.schema.json` | `examples/auth.json` |
| Duty arrangement sheet | A to B and C | `duty-arrangement-sheet.schema.json` | `examples/duty-arrangement-sheet.json` |
| Generated sheet document | A to B and C | `sheet-document.schema.json` | `examples/sheet-document.json` |
| Audit event | A to B and C | `audit-event.schema.json` | `examples/audit-event.json` |
| Roster view | A to B and C | `roster.schema.json` | `examples/roster.json` |
| Leave record | A to B and C | `leave.schema.json` | `examples/leave.json` |
| Duty change (cover, swap, cancellation) | A to B and C | `duty-change.schema.json` | `examples/duty-change.json` |
| Attendance record (v0, still a draft) | A to B | `attendance.schema.json` | `examples/attendance.json` |
| Attendance record (v1, breaking) | A to B | `v1/attendance.schema.json` | `v1/examples/attendance.json` |
| Solver input | A to C | `solver-input.schema.json` | `examples/solver-input.json` |
| Solver output | C to B | `solver-output.schema.json` | `examples/solver-output.json` |
| Validation result | A to B and C | `validation.schema.json` | `examples/validation.json` |

The attendance v1 contract supersedes v0 with record identity, status labels,
remarks and actor/time fields, and configurable status codes. v0 stays in place
until all three tracks have moved; see
[decision 0005](../decisions/0005-attendance.md).

## Versioning

The version is in the schema `$id`, for example
`https://imd-mwo.local/contracts/v0/roster.schema.json`.

- Additive, backward compatible changes stay in `v0`.
- A breaking change copies the files to `v1/` and leaves `v0` in place until all
  three tracks have moved.
- Never reuse a version number.

## Validation

Every example is validated against its schema, and the seed files are validated against
the staff and sheet contracts, by `solver/tests/contracts.test.ts`:

```bash
npm run test:solver
```

CI runs the same command. The solver's Zod schemas in `solver/src/contracts.ts` are
checked against the same examples, so the runtime types and the published schema cannot
drift apart silently.

## Approval

A contract change needs approval from all three tracks. Open the pull request with the
`docs/contracts` change called out, and say which version it affects.

## Open questions baked into these drafts

These are assumptions, not confirmed rules. See `docs/rules.md` and `docs/assumptions.md`.

- `min_staffing` is configuration; minimum staffing is question 3.
- `rest_after_night` is an optional assumption; rest rules are question 4.
- Leave types are the five seen on the sheets; question 8.
- Duty codes include `MJ`, `EJ` and `D1`; the meaning of `D1` is question 6.
- `vacated_duty` is `null` when leave fell on a rest day.
