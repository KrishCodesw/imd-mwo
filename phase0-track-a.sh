#!/usr/bin/env bash
# Track A, Phase 0: "Rules discovery: admin questions, docs/rules.md, assumptions, schema draft".
# Creates a branch, writes the admin question list, a database schema draft and assumptions,
# commits, pushes and opens a pull request.
# 
# Run from the root of the repo, with a clean working tree. Needs git and gh (gh auth login).
# Usage: bash phase0-track-a.sh [reviewer-github-handle]      (default reviewer: devdotyash)
set -euo pipefail

REVIEWER="${1:-devdotyash}"
BRANCH="a/rules-discovery"

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is not clean. Commit or stash your changes first." >&2
  exit 1
fi

git checkout main
git pull --ff-only
git checkout -b "$BRANCH"

mkdir -p docs/schema

# ---------------------------------------------------------------------------
cat > docs/admin-questions.md <<'EOF'
# Questions for the MWO admin

Use this list in the meeting with whoever prepares the duty arrangement sheets.
Write the answers in the last column. Once an answer is confirmed, move it to the Confirmed table
in `docs/rules.md` and remove the matching entry from `docs/assumptions.md`.

"Rules #" refers to the numbered open questions in `docs/rules.md`.

## Bring to the meeting

- The two duty arrangement sheets (dated 28 and 29 Oct 2026) to walk through.
- The demo or a roster grid sketch, so they can react to something concrete.

## Ask them for

- The last 2 to 3 months of duty arrangement sheets. We will use them to test the cover suggestions.
- The current staff list with designations and batches.
- Any written leave or duty rules they follow.

## A. Roster cycle and batches

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| A1 | What is a batch, and how many are there? Does each batch run the same cycle starting on a different day? | Roster generation | 1 | |
| A2 | Confirm the cycle E, M, E, M/N, -, N, -, OFF: is the order right, and is it 8 days long? | Roster generation | 2 | |
| A3 | What does M/N mean? Morning or Night by choice, or both in one day? | Roster generation | 2 | |
| A4 | What is the difference between "-" and OFF? Is "-" a rest day after night duty and OFF the weekly off? | Who can be called in | 2 | |
| A5 | Do all designations follow the same cycle, or does it differ for Meteorologists, Scientific Assistants and MTS? | Roster generation | | |
| A6 | Who decides a person's batch and start day, and when does it change? | Admin screens | | |

## B. Shifts and staffing

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| B1 | What are the timings of M, E, N, MJ, EJ and D1? | Rest rules, display | | |
| B2 | What is the minimum number of people on each shift, per designation? | Staffing check, solver | 3 | |
| B3 | Can one designation cover another (for example a Meteorologist for a Scientific Assistant)? | Solver | 5 | |
| B4 | What are the rest rules? Can M follow N? Is there a limit on consecutive nights or duties per week? | Validation | 4 | |
| B5 | Is overtime tracked or paid? What does "O.T arrangement" in the sheet title cover? Is there a monthly cap? | Workload fairness | | |
| B6 | Does staffing change on weekends or holidays? | Staffing check | | |

## C. Juhu and special duties

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| C1 | What are MJ, EJ and D1? Is Juhu a separate unit with its own staff, or shared with MWO? | Duty codes, data model | 6 | |
| C2 | What does "in place of Forecast" mean on the sheets? | Sheet generator | 7 | |
| C3 | Who can work at Juhu? Can one person do MWO and Juhu on the same day? (On the 28 Oct sheet, one person's Juhu EJ was cancelled while she was on E at MWO.) | Validation | 6 | |
| C4 | Are there other duty codes that do not appear in the two sheets? | Duty codes | 6 | |

## D. Leave and attendance

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| D1 | Which leave types are in use? What is "CH" in the attendance list? | Leave model | 8 | |
| D2 | Who approves leave, and how is it requested today (paper, email, WhatsApp)? | Leave workflow | | |
| D3 | Is leave already tracked in another IMD system? Should we read from it instead of entering it again? | Integration | 10 | |
| D4 | Are leave balances tracked per person? Where? | Leave balances | | |
| D5 | When leave is approved, does the vacated duty always need cover? | Solver trigger | | |
| D6 | How is attendance recorded today, and who marks it? | Attendance page | | |

## E. Swaps and cover

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| E1 | Walk us through the swap between Aarti Thakur and Avinash Sarvekar for the N duties on 30 and 31 Oct: who asked, and who approved? | Swap flow | | |
| E2 | How do you choose who covers a gap? What do you check? | Solver rules | | |
| E3 | Are swaps repaid? Is it tracked, and for how long? | Swap ledger | | |
| E4 | When someone works on a rest day or weekly off, how is the compensatory leave granted? | Ledger, leave | | |
| E5 | Can staff agree swaps among themselves, or only through the admin? | Workflow | | |

## F. Process and approval

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| F1 | How far ahead is a duty arrangement made? The sheets cover 1 to 3 days. How often are there last-minute changes? | Workflow | | |
| F2 | Who signs ("For Head")? Who has to approve a change? | Approval step | | |
| F3 | How do staff receive the sheet today (notice board, WhatsApp, email)? | Notifications | | |
| F4 | What goes wrong most often right now? | Priorities | | |
| F5 | How long does it take to prepare one sheet? | Success measure | | |

## G. Notifications, hosting and data

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| G1 | Which channels are allowed for notifying staff (email, SMS, WhatsApp)? | Notifications | 9 | |
| G2 | Is there an approved server or hosting? Are there security or data policies for staff personal data? | Deployment | 9 | |
| G3 | Should sheets and the app be in English, Hindi, or both? | Interface | | |
| G4 | Who will be the admin users, and how many? | Roles | | |

## H. Pilot

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| H1 | Which batch or month could we run in parallel with Excel as a pilot? | Pilot plan | | |
EOF

# ---------------------------------------------------------------------------
cat > docs/schema/schema.draft.sql <<'EOF'
-- DRAFT database schema (PostgreSQL). Stack-neutral: any ORM can be generated from this.
-- Covers what Phases 1 to 3 need. Notifications come later.
-- Nothing here is final. Items that depend on unanswered questions are marked QUESTION.
-- See docs/admin-questions.md and docs/assumptions.md.

CREATE TABLE designations (
  id          serial PRIMARY KEY,
  name        text NOT NULL UNIQUE,   -- Meteorologist-A, Meteorologist-B, Scientific Assistant, MTS
  group_name  text NOT NULL           -- grouping used for staffing checks. QUESTION B2, B3
);

-- QUESTION A1: what a batch really is. Assumed: staff who share a roster cycle with a start offset.
CREATE TABLE batches (
  id            serial PRIMARY KEY,
  name          text NOT NULL UNIQUE,
  cycle_offset  integer NOT NULL DEFAULT 0 CHECK (cycle_offset >= 0)
);

CREATE TABLE staff (
  id              serial PRIMARY KEY,
  name            text NOT NULL,
  designation_id  integer NOT NULL REFERENCES designations(id),
  batch_id        integer REFERENCES batches(id),
  active          boolean NOT NULL DEFAULT true
);

-- QUESTION C1, C4: full list of duty codes. Assumed from the sheets and the project document.
CREATE TABLE duty_codes (
  code      text PRIMARY KEY,         -- M, E, N, -, OFF, MJ, EJ, D1
  label     text NOT NULL,
  location  text NOT NULL DEFAULT 'MWO' CHECK (location IN ('MWO', 'Juhu')),
  is_duty   boolean NOT NULL          -- false for rest codes ("-", OFF)
);

-- The repeating default roster, for example E, M, E, M/N, -, N, -, OFF.
CREATE TABLE roster_cycles (
  id      serial PRIMARY KEY,
  name    text NOT NULL UNIQUE,
  length  integer NOT NULL CHECK (length > 0)
);

-- duty is plain text until QUESTION A3 (meaning of "M/N") is answered.
CREATE TABLE roster_cycle_days (
  cycle_id  integer NOT NULL REFERENCES roster_cycles(id) ON DELETE CASCADE,
  position  integer NOT NULL CHECK (position >= 0),
  duty      text NOT NULL,
  PRIMARY KEY (cycle_id, position)
);

-- Admin edits on top of the generated roster. One duty per person per date.
CREATE TABLE roster_overrides (
  staff_id    integer NOT NULL REFERENCES staff(id),
  duty_date   date NOT NULL,
  duty_code   text NOT NULL REFERENCES duty_codes(code),
  reason      text,
  created_by  integer,                 -- users.id, added below
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_id, duty_date)
);

-- QUESTION D1: only the types seen on the sheets are listed. Add the rest once confirmed.
CREATE TABLE leave_types (
  code  text PRIMARY KEY,              -- CL, EL, PL, RH, C-off
  name  text NOT NULL
);

CREATE TYPE leave_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

CREATE TABLE leaves (
  id            serial PRIMARY KEY,
  staff_id      integer NOT NULL REFERENCES staff(id),
  leave_date    date NOT NULL,
  leave_type    text NOT NULL REFERENCES leave_types(code),
  status        leave_status NOT NULL DEFAULT 'pending',
  vacated_duty  text,                  -- the duty this leave removed (null if it fell on a rest day)
  approved_by   integer,               -- users.id
  approved_at   timestamptz,
  UNIQUE (staff_id, leave_date)
);

-- Someone working a duty to cover a gap or swap. Created only after admin approval.
CREATE TABLE cover_assignments (
  id                 serial PRIMARY KEY,
  staff_id           integer NOT NULL REFERENCES staff(id),
  duty_date          date NOT NULL,
  duty_code          text NOT NULL REFERENCES duty_codes(code),
  covers_staff_id    integer REFERENCES staff(id),   -- null when covering minimum staffing generally
  remark             text,             -- replaces the free-text "in place of ..." note on the sheets
  source             text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'suggested')),
  approved_by        integer,          -- users.id
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (staff_id, duty_date)
);

-- What is owed after a cover or swap. QUESTION E3, E4: how repayment really works.
CREATE TABLE swap_ledger (
  id                 serial PRIMARY KEY,
  cover_id           integer NOT NULL REFERENCES cover_assignments(id),
  owed_to_staff_id   integer NOT NULL REFERENCES staff(id),
  owed_by_staff_id   integer REFERENCES staff(id),
  description        text NOT NULL,    -- for example "one compensatory off"
  settled_on         date
);

CREATE TABLE users (
  id        serial PRIMARY KEY,
  staff_id  integer REFERENCES staff(id),
  login     text NOT NULL UNIQUE,
  role      text NOT NULL CHECK (role IN ('admin', 'staff'))
);

ALTER TABLE roster_overrides ADD FOREIGN KEY (created_by) REFERENCES users(id);
ALTER TABLE leaves ADD FOREIGN KEY (approved_by) REFERENCES users(id);
ALTER TABLE cover_assignments ADD FOREIGN KEY (approved_by) REFERENCES users(id);

-- Who changed what and why.
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  actor_id    integer REFERENCES users(id),
  action      text NOT NULL,
  entity      text NOT NULL,
  entity_id   text NOT NULL,
  before      jsonb,
  after       jsonb,
  at          timestamptz NOT NULL DEFAULT now()
);

-- Seed data that the sheets already confirm.
INSERT INTO designations (name, group_name) VALUES
  ('Meteorologist-A', 'Meteorologist'),
  ('Meteorologist-B', 'Meteorologist'),
  ('Scientific Assistant', 'Support'),
  ('MTS', 'Support');

INSERT INTO duty_codes (code, label, location, is_duty) VALUES
  ('M',   'Morning', 'MWO',   true),
  ('E',   'Evening', 'MWO',   true),
  ('N',   'Night',   'MWO',   true),
  ('-',   'Rest',    'MWO',   false),
  ('OFF', 'Off',     'MWO',   false),
  ('MJ',  'Morning, Juhu', 'Juhu', true),
  ('EJ',  'Evening, Juhu', 'Juhu', true),
  ('D1',  'D1 (meaning unconfirmed)', 'Juhu', true);

INSERT INTO leave_types (code, name) VALUES
  ('CL', 'Casual Leave'),
  ('EL', 'Earned Leave'),
  ('PL', 'Paternity Leave'),
  ('RH', 'Restricted Holiday'),
  ('C-off', 'Compensatory Leave');
EOF

cat > docs/schema/README.md <<'EOF'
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
EOF

# ---------------------------------------------------------------------------
if ! grep -q "Schema draft assumptions" docs/assumptions.md; then
cat >> docs/assumptions.md <<'EOF'

## Schema draft assumptions

Used in `docs/schema/schema.draft.sql`. Replace with confirmed answers from `docs/admin-questions.md`.

- A batch is a group of staff sharing the roster cycle with a start offset (question A1).
- The roster cycle is stored as text per day, so "M/N" is kept as written until its meaning is known (A3).
- Duty codes are M, E, N, "-", OFF, MJ, EJ and D1. D1's meaning is unknown (C1).
- Only the five leave types seen on the sheets (CL, EL, PL, RH, C-off) are seeded (D1).
- A person has at most one duty and at most one leave record per date.
- A leave on a rest day records no vacated duty.
- Cover is created only after the admin approves it.
EOF
fi

# ---------------------------------------------------------------------------
git add docs/admin-questions.md docs/schema docs/assumptions.md
git commit -m "a: add admin question list, schema draft and assumptions"
git push -u origin "$BRANCH"

ISSUE="$(gh issue list --search "Rules discovery in:title" --state open --json number --jq '.[0].number' 2>/dev/null || true)"
REF=""
[ -n "$ISSUE" ] && REF="Refs #$ISSUE (not closing it: the issue is done when the meeting answers are in docs/rules.md)."

BODY="$(mktemp)"
cat > "$BODY" <<EOF
## What and why

Track A, Phase 0. Prepares for the meeting with the MWO admin and gives the team a first data model to react to.

- \`docs/admin-questions.md\`: structured question list (roster cycle, staffing, Juhu, leave, swaps, process, hosting, pilot) with an answer column, mapped to the open questions in \`docs/rules.md\`.
- \`docs/schema/schema.draft.sql\` and \`docs/schema/README.md\`: PostgreSQL draft of the data model. Stack-neutral.
- \`docs/assumptions.md\`: the guesses the schema depends on.

$REF

## How to review

- Read \`docs/admin-questions.md\` and say what is missing or unclear before the meeting.
- Skim \`schema.draft.sql\`. Does one-duty-per-person-per-date, and leave recording the vacated duty, match how you expect to build?

## Notes

- No rules are marked confirmed. Everything unresolved is a QUESTION comment or an assumption.
- No application code, so the stack decision is not blocked by this PR.
EOF

gh pr create \
  --base main \
  --head "$BRANCH" \
  --title "a: admin questions, schema draft and assumptions (Phase 0)" \
  --body-file "$BODY" \
  --reviewer "$REVIEWER" \
  --label track-a \
  --milestone "M0 Foundations"

rm -f "$BODY"
echo "Pull request opened. Reviewer: $REVIEWER"
