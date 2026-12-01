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
