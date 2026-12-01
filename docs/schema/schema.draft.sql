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
