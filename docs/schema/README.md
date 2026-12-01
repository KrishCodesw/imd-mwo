# Schema draft

`schema.draft.sql` is a PostgreSQL draft of the data model, written before the stack is final.
Use it as the starting point for migrations once the stack is accepted (`docs/decisions/0001-stack.md`).

Design choices to review:

- The default roster is stored as a cycle plus a per-batch offset. Admin edits are separate rows in
  `roster_overrides`, so the generated roster can be regenerated without losing edits.
- A leave records the duty it vacated (`vacated_duty`). The cover suggestion needs this to know what to fill.
- Cover assignments replace the free-text "in place of ..." remark with structured data, and
  `swap_ledger` tracks what is owed.
- One duty per person per date is enforced by primary and unique keys.
- Cover is created only after approval, so a suggestion never changes the live roster.

Every `QUESTION` comment in the SQL points to `docs/admin-questions.md`.
