# Seed data

Sample data for development and tests. This is the only place sample staff data lives.

| File | Contents |
|---|---|
| `staff.json` | 16 sample staff with designation and group |
| `sample_duty_arrangements.json` | Rows from the duty arrangement sheets dated 28 and 29 Oct 2026 |

The data is read from the two sheets. Designations, groups and duty codes are readings
recorded in `docs/assumptions.md`; they are not confirmed MWO rules.

## Repeatable seed process

1. Only change these files when new sample sheets are provided. Do not invent rows.
2. Run `npm run test:solver`. It validates both files against the contracts in
   `docs/contracts/` and checks that every sheet row refers to a known person.
3. Person ids are derived from the name, so there is no id column to maintain:

   ```text
   "Aarti Thakur" -> "aarti-thakur"
   ```

   The rule is `seedId` in `solver/src/seed.ts`. The same name always produces the
   same id, and loading the seed twice produces identical records.
4. Track A's database loader reads these files and applies them idempotently using
   those ids. It must not require manual edits after the first load.

## Rules the files must keep

- A person's name is unique after normalisation (`A B` and `a  b` collide).
- Every row in `sample_duty_arrangements.json` refers to a person in `staff.json`.
- The designation on a sheet row matches `staff.json`.

`solver/tests/seed.test.ts` enforces all three.

## What this is not

This is not the production roster. The system suggests changes and an admin approves
them; these files never change the live roster.
