#!/usr/bin/env bash
# Writes the MWO duty roster repo skeleton into the current directory.
# Usage (from the root of your cloned, empty repo):
#   bash scaffold.sh <github-handle-A> <github-handle-B> <github-handle-C>
set -euo pipefail

A="${1:?usage: bash scaffold.sh <handleA> <handleB> <handleC>}"
B="${2:?usage: bash scaffold.sh <handleA> <handleB> <handleC>}"
C="${3:?usage: bash scaffold.sh <handleA> <handleB> <handleC>}"

mkdir -p apps/web services/api solver/tests docs/contracts docs/decisions seed .github/workflows .github/ISSUE_TEMPLATE

cat > README.md <<'EOF'
# MWO Duty Roster System

A web app for MWO Mumbai that replaces the daily manual Excel "Duty Arrangement" sheets:
default roster, admin edits, leave and attendance, staffing checks, suggested cover,
the generated duty arrangement sheet, and notifications. The admin approves every change.

## Layout

| Folder | What lives here | Track owner |
|---|---|---|
| `services/api` | Backend: roster, leave, swap ledger, notifications | A |
| `apps/web` | Frontend: login, roster grid, attendance, suggestions, staff view | B |
| `solver` | Validation and cover solver (pure Python, tested) | C |
| `docs` | Rules, assumptions, decisions, contracts, user guide | all |
| `seed` | Staff list and sample duty arrangements from the 28 and 29 Oct 2026 sheets | all |

## Start here

1. Read `docs/rules.md`. Several rules are still open and block specific work.
2. Copy `.env.example` to `.env`, then run `docker compose up -d` to start the database.
3. Pick an issue from the current GitHub Milestone with your track label.

## Working rules

- `main` is always working. Never push to it; open a pull request.
- Branch names: `a/roster-api`, `b/roster-grid`, `c/validation` (track letter, then topic).
- Every pull request needs one review from someone else. Rotation: A reviews B, B reviews C, C reviews A.
- Issue titles start with their point estimate, for example `[3] Roster API: month endpoint`.
- Change anything in `docs/contracts` only with a pull request all three approve.
- Done means: merged to `main`, CI green, tests for new logic, docs updated if a rule or contract changed.

## Stack

Not decided yet. Proposal: Next.js (TypeScript), FastAPI, PostgreSQL, OR-Tools, Docker, GitHub Actions.
Record the decision in `docs/decisions/0001-stack.md`.
EOF

cat > .gitignore <<'EOF'
.env
node_modules/
.next/
dist/
__pycache__/
.pytest_cache/
.venv/
*.pyc
.DS_Store
EOF

cat > .env.example <<'EOF'
POSTGRES_USER=roster
POSTGRES_PASSWORD=change-me
POSTGRES_DB=roster
POSTGRES_PORT=5432
EOF

cat > docker-compose.yml <<'EOF'
# Database only for now. Add api and web services once the stack is decided.
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    ports:
      - "${POSTGRES_PORT:-5432}:5432"
    volumes:
      - dbdata:/var/lib/postgresql/data
volumes:
  dbdata:
EOF

cat > .github/CODEOWNERS <<EOF
/services/api/ @${A}
/apps/web/ @${B}
/solver/ @${C}
/docs/ @${A} @${B} @${C}
/seed/ @${A} @${B} @${C}
EOF

cat > .github/pull_request_template.md <<'EOF'
## What and why

## Track
- [ ] A  - [ ] B  - [ ] C

## Checklist
- [ ] CI is green
- [ ] Tests added for new logic
- [ ] `docs/rules.md` or `docs/contracts` updated if a rule or contract changed
- [ ] Reviewer is someone other than me (A reviews B, B reviews C, C reviews A)
EOF

cat > .github/ISSUE_TEMPLATE/task.md <<'EOF'
---
name: Task
about: A unit of work for one track
title: "[points] Topic"
labels: ""
---

## Goal

## Done when

## Depends on (contracts, other issues)
EOF

cat > .github/workflows/ci.yml <<'EOF'
name: ci
on:
  pull_request:
  push:
    branches: [main]
jobs:
  python:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install -r solver/requirements.txt
      - run: pytest solver
  json:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Validate JSON files
        run: |
          for f in $(git ls-files '*.json'); do
            python3 -m json.tool "$f" > /dev/null || { echo "Invalid JSON: $f"; exit 1; }
          done
EOF

cat > apps/web/README.md <<'EOF'
# apps/web (Track B)

Frontend. Stack to be confirmed (see `docs/decisions/0001-stack.md`).
Build against sample JSON in `seed/` and the contracts in `docs/contracts/` until the API is ready.
EOF

cat > services/api/README.md <<'EOF'
# services/api (Track A)

Backend: roster generation, leave, swap ledger, notifications.
Stack to be confirmed (see `docs/decisions/0001-stack.md`).
EOF

cat > solver/README.md <<'EOF'
# solver (Track C)

Validation (double duty, rest rule, minimum staffing) and the cover solver.
Pure Python with tests. Input and output formats are in `docs/contracts/`.
Test fixtures come from `seed/sample_duty_arrangements.json`.
EOF

cat > solver/requirements.txt <<'EOF'
pytest>=8
EOF

cat > solver/tests/test_seed.py <<'EOF'
import json
from pathlib import Path

SEED = Path(__file__).resolve().parents[2] / "seed"


def load(name):
    return json.loads((SEED / name).read_text(encoding="utf-8"))


def test_staff_seed():
    staff = load("staff.json")
    assert len(staff) == 16
    assert all({"name", "designation", "group"} <= set(s) for s in staff)


def test_sample_rows_reference_known_staff():
    names = {s["name"] for s in load("staff.json")}
    rows = load("sample_duty_arrangements.json")
    assert rows
    assert all(r["name"] in names for r in rows)
    assert all(r["kind"] in {"leave", "cover", "roster", "cancelled"} for r in rows)
EOF

cat > docs/rules.md <<'EOF'
# Rules

Rules we have confirmed with MWO go in the first table. Everything else is an open question.
Do not hard-code a rule here in code until it is in the confirmed table.

## Confirmed

| Rule | Answer | Confirmed by | Date |
|---|---|---|---|
| (none yet) | | | |

## Open questions (Track A raises these with the admin in Phase 0)

| # | Question | Blocks |
|---|---|---|
| 1 | What is a "batch"? | A (generation), C (validation) |
| 2 | What do "M/N" and "-" mean in the roster cycle E, M, E, M/N, -, N, -, OFF, and how does "-" differ from OFF? | A, C |
| 3 | Minimum staffing per shift and designation? | C |
| 4 | Rest rules between shifts? | C |
| 5 | Can one designation cover another (Meteorologist for Scientific Assistant, and so on)? | C |
| 6 | How are Juhu duties (MJ, EJ) and D1 handled? They are on the sheets but not in the five duty options. | A, B, C |
| 7 | What does "in place of Forecast" mean? | C |
| 8 | Which leave types are needed, and what is "CH"? | A, B |
| 9 | Which notification channel is allowed, and where can the system be hosted? | A, C |
| 10 | Is leave already approved in another IMD system? | A, B |
EOF

cat > docs/assumptions.md <<'EOF'
# Assumptions

Anything we build on a guess goes here until it is confirmed and moved to `rules.md`.

- Abbreviations in the sheets: Mau.Vi.A and Mau.Vi.B are Meteorologist-A and Meteorologist-B; Scientific Assistant (SA); MTS is Multi-Tasking Staff. These are readings of the Hindi abbreviations, not confirmed.
- M, E, N are Morning, Evening, Night. MJ and EJ are Morning and Evening at Juhu.
- The sheets are amendments to a base roster, issued ahead of the duty date, so one date can appear on two sheets.
- Red rows on a sheet are approved leave; the other rows are cover or swaps.
EOF

cat > docs/decisions/0001-stack.md <<'EOF'
# 0001: Technology stack

Status: proposed

Proposal: Next.js (TypeScript) frontend, FastAPI backend, PostgreSQL, OR-Tools for the solver,
Docker, GitHub Actions. Choose what all three of us are comfortable with, then set the status to accepted.

Also decide: hosting, and the notification channel (see `docs/rules.md`, questions 9).
EOF

cat > docs/contracts/README.md <<'EOF'
# Contracts

Formats shared between tracks. Draft versions. Changes need a pull request all three approve.

| Contract | Between | File |
|---|---|---|
| Solver input | A to C | `solver-input.schema.json` |
| Solver output | C to B | `solver-output.schema.json` |
| Roster API, leave record, sheet data | A to B and C | to be written in Phase 0 |
EOF

cat > docs/contracts/solver-input.schema.json <<'EOF'
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "SolverInput (draft)",
  "type": "object",
  "required": ["rules", "staff", "roster", "leaves"],
  "properties": {
    "rules": {
      "type": "object",
      "description": "Loaded from the rules config. Minimum staffing per shift and designation group.",
      "properties": {
        "min_staffing": {
          "type": "object",
          "additionalProperties": {
            "type": "object",
            "additionalProperties": {"type": "integer", "minimum": 0}
          }
        }
      }
    },
    "staff": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "name", "designation", "group"],
        "properties": {
          "id": {"type": "string"},
          "name": {"type": "string"},
          "designation": {"type": "string"},
          "group": {"type": "string"}
        }
      }
    },
    "roster": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["staff_id", "date", "duty"],
        "properties": {
          "staff_id": {"type": "string"},
          "date": {"type": "string", "format": "date"},
          "duty": {"type": "string"}
        }
      }
    },
    "leaves": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["staff_id", "date", "type", "vacated_duty"],
        "properties": {
          "staff_id": {"type": "string"},
          "date": {"type": "string", "format": "date"},
          "type": {"type": "string"},
          "vacated_duty": {"type": "string"}
        }
      }
    },
    "ledger": {
      "type": "array",
      "description": "Open swap obligations: who covered whom and what is still owed.",
      "items": {"type": "object"}
    }
  }
}
EOF

cat > docs/contracts/solver-output.schema.json <<'EOF'
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "SolverOutput (draft)",
  "type": "object",
  "required": ["proposals", "unfilled"],
  "properties": {
    "proposals": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["staff_id", "date", "shift", "reason"],
        "properties": {
          "staff_id": {"type": "string"},
          "date": {"type": "string", "format": "date"},
          "shift": {"type": "string"},
          "covers_staff_id": {"type": ["string", "null"]},
          "reason": {"type": "string"},
          "score": {"type": "number"}
        }
      }
    },
    "unfilled": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["date", "shift", "group", "missing"],
        "properties": {
          "date": {"type": "string", "format": "date"},
          "shift": {"type": "string"},
          "group": {"type": "string"},
          "missing": {"type": "integer", "minimum": 1}
        }
      }
    }
  }
}
EOF

cat > seed/staff.json <<'EOF'
[
  {"name": "Aarti Thakur", "designation": "Meteorologist-A", "group": "Meteorologist"},
  {"name": "Avinash Sarvekar", "designation": "Meteorologist-A", "group": "Meteorologist"},
  {"name": "Amit Kumar", "designation": "Meteorologist-A", "group": "Meteorologist"},
  {"name": "Ajit Kavatkar", "designation": "Meteorologist-A", "group": "Meteorologist"},
  {"name": "Vinod Naik", "designation": "Meteorologist-A", "group": "Meteorologist"},
  {"name": "Sunil Patel", "designation": "Meteorologist-A", "group": "Meteorologist"},
  {"name": "Harshlata Nagarikar", "designation": "Meteorologist-A", "group": "Meteorologist"},
  {"name": "Manoj Ingulkar", "designation": "Meteorologist-B", "group": "Meteorologist"},
  {"name": "Rahul Yadav", "designation": "Scientific Assistant", "group": "Support"},
  {"name": "Vijay Kalal", "designation": "Scientific Assistant", "group": "Support"},
  {"name": "Aakanksha Tirpude", "designation": "Scientific Assistant", "group": "Support"},
  {"name": "Ganesh Mistry", "designation": "MTS", "group": "Support"},
  {"name": "Amol Karawade", "designation": "MTS", "group": "Support"},
  {"name": "Dasharath Jadhav", "designation": "MTS", "group": "Support"},
  {"name": "Bajrang Kamble", "designation": "MTS", "group": "Support"},
  {"name": "Ajit Ambhore", "designation": "MTS", "group": "Support"}
]
EOF

cat > seed/sample_duty_arrangements.json <<'EOF'
[
  {"sheet_date": "2026-10-28", "location": "MWO", "date": "2026-10-29", "name": "Aarti Thakur", "designation": "Meteorologist-A", "duty": "E", "leave_type": null, "remark": "As per roster", "kind": "roster"},
  {"sheet_date": "2026-10-28", "location": "MWO", "date": "2026-10-29", "name": "Amit Kumar", "designation": "Meteorologist-A", "duty": "E", "leave_type": "Restricted Holiday", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-28", "location": "MWO", "date": "2026-10-29", "name": "Amol Karawade", "designation": "MTS", "duty": "N", "leave_type": null, "remark": "In place of M of 29-10-2026 and E of 30-10-2026", "kind": "cover"},
  {"sheet_date": "2026-10-28", "location": "MWO", "date": "2026-10-30", "name": "Avinash Sarvekar", "designation": "Meteorologist-A", "duty": "N", "leave_type": null, "remark": "In place of N of 31-10-2026", "kind": "cover"},
  {"sheet_date": "2026-10-28", "location": "MWO", "date": "2026-10-31", "name": "Aarti Thakur", "designation": "Meteorologist-A", "duty": "N", "leave_type": null, "remark": "In place of N of 30-10-2026", "kind": "cover"},
  {"sheet_date": "2026-10-28", "location": "MWO", "date": "2026-10-31", "name": "Rahul Yadav", "designation": "Scientific Assistant", "duty": "E", "leave_type": "Compensatory Leave", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-28", "location": "MWO", "date": "2026-10-31", "name": "Dasharath Jadhav", "designation": "MTS", "duty": "M", "leave_type": "Compensatory Leave", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-28", "location": "Juhu", "date": "2026-10-29", "name": "Aarti Thakur", "designation": "Meteorologist-A", "duty": "EJ", "leave_type": null, "remark": "Cancelled", "kind": "cancelled"},
  {"sheet_date": "2026-10-28", "location": "Juhu", "date": "2026-10-29", "name": "Aakanksha Tirpude", "designation": "Scientific Assistant", "duty": "EJ", "leave_type": null, "remark": "In place of D1", "kind": "cover"},
  {"sheet_date": "2026-10-28", "location": "Juhu", "date": "2026-10-31", "name": "Harshlata Nagarikar", "designation": "Meteorologist-A", "duty": "EJ", "leave_type": "Casual Leave", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-28", "location": "Juhu", "date": "2026-10-31", "name": "Sunil Patel", "designation": "Meteorologist-A", "duty": "EJ", "leave_type": null, "remark": "In place of Forecast", "kind": "cover"},
  {"sheet_date": "2026-10-29", "location": "MWO", "date": "2026-10-30", "name": "Manoj Ingulkar", "designation": "Meteorologist-B", "duty": "E", "leave_type": null, "remark": "In place of M of 30-10-2026", "kind": "cover"},
  {"sheet_date": "2026-10-29", "location": "MWO", "date": "2026-10-30", "name": "Avinash Sarvekar", "designation": "Meteorologist-A", "duty": "M", "leave_type": null, "remark": "In place of E of 30-10-2026", "kind": "cover"},
  {"sheet_date": "2026-10-29", "location": "MWO", "date": "2026-10-30", "name": "Ganesh Mistry", "designation": "MTS", "duty": "M", "leave_type": "Casual Leave", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-29", "location": "MWO", "date": "2026-11-01", "name": "Ajit Kavatkar", "designation": "Meteorologist-A", "duty": "E", "leave_type": "Casual Leave", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-29", "location": "MWO", "date": "2026-11-01", "name": "Vinod Naik", "designation": "Meteorologist-A", "duty": "E", "leave_type": "Casual Leave", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-29", "location": "MWO", "date": "2026-11-01", "name": "Vijay Kalal", "designation": "Scientific Assistant", "duty": "M", "leave_type": "Earned Leave", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-29", "location": "MWO", "date": "2026-11-01", "name": "Rahul Yadav", "designation": "Scientific Assistant", "duty": "M", "leave_type": "Paternity Leave", "remark": "Approved", "kind": "leave"},
  {"sheet_date": "2026-10-29", "location": "Juhu", "date": "2026-11-01", "name": "Bajrang Kamble", "designation": "MTS", "duty": "MJ", "leave_type": null, "remark": "In place of Forecast", "kind": "cover"},
  {"sheet_date": "2026-10-29", "location": "Juhu", "date": "2026-11-01", "name": "Ajit Ambhore", "designation": "MTS", "duty": "EJ", "leave_type": null, "remark": "In place of MJ of 01-11-2026", "kind": "cover"}
]
EOF

echo "Scaffold written. Next: git add -A && git commit -m 'Initial scaffold' && git push"
