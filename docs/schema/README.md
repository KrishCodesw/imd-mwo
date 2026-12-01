# Database schema draft

`schema.draft.sql` is a PostgreSQL design draft. It is not a production migration.

The accepted stack uses Prisma for the data model and migrations. Track A must review the draft against the answers in `docs/admin-questions.md` and the Confirmed table in `docs/rules.md` before creating `schema.prisma` or applying migrations.

Current design points to review:

- The default roster uses a cycle and a per-batch offset.
- Admin edits are separate from the generated roster.
- Leave records retain the duty that they vacated.
- Cover assignments and the swap ledger use structured records.
- A cover suggestion does not change the live roster. Admin approval is required.

Every `QUESTION` comment in the SQL points to an open question. Do not treat an assumption as a confirmed rule.
