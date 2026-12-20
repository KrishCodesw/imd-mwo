# 0005: Phase 5 attendance

Status: accepted
Date: 2026-12-18
Decided by: project maintainer

## Context

Phase 5 adds attendance to the MWO Duty Roster System. `docs/rules.md` left the
attendance process open (`ATT-009`, `ATT-010`) and the only attendance artefact was
the draft `docs/contracts/attendance.schema.json`, which fixed three statuses and
had no record identity, actor or timestamps.

The maintainer agreed the following Phase 5 behaviour before implementation:

- attendance is displayed inside the duty roster, not on a separate page;
- duty codes are never replaced or hidden by attendance;
- approved leave stays separate and is not an attendance status;
- an absent record is shown as `NOT_RECORDED` and is never invented as `Present`;
- attendance defaults to `present`, `absent` and `leave` but the catalog must be
  configurable if IMD proposes changes;
- administrators edit attendance; employees are read-only for now;
- attendance is not added to duty sheets or the Excel export.

## Decision

### 1. Attendance sits inside the roster

The monthly roster grid, the date-wise board and the mobile day agenda render a
compact attendance badge under the duty code when a record exists. A day without a
record has no badge; the absence of a badge means `NOT_RECORDED`. The duty code,
location and approved-leave marker are never replaced or hidden.

The same staff + date record is shown under every duty entry for that staff member
and date while `DUTY-009` (one duty per staff per date) remains unresolved.

### 2. Status catalog is data

Attendance statuses live in the `attendance_statuses` table. The migration and seed
insert the three defaults as sample data (`is_sample = true`):

| Code | Label |
|---|---|
| `present` | Present |
| `absent` | Absent |
| `leave` | Leave |

Codes and labels are returned by the API. The frontend renders labels from the API
and does not assume a fixed set of codes. Administrators with
`attendance:manage` can add, relabel, reorder and deactivate statuses; a status in
use by a record cannot be deleted.

`NOT_RECORDED` is virtual. It is the absence of a row and is never stored or
returned as an attendance record.

### 3. Leave stays separate

Approved leave continues to come from `GET /api/leave/blocks?month=YYYY-MM` and is
rendered as its own marker beside the duty code. Attendance never converts an
absence into leave, and a leave record is not proof of attendance (`ATT-007`,
`ATT-011`). Attendance statuses may include `leave` as a configurable code, but the
roster keeps the approved-leave marker distinct from the attendance badge.

### 4. Editing is immediate and admin-only

Attendance is saved with `PUT /api/attendance` and cleared with
`DELETE /api/attendance/:staffId/:date` (idempotent `204`). Edits are immediate and
independent of the roster draft/undo flow; they never change roster entries.

New permissions:

- `attendance:read` — `ADMIN`, `EMPLOYEE`
- `attendance:write` — `ADMIN`
- `attendance:manage` — `ADMIN` (status catalog)

Admin-only write is an engineering assumption until MWO answers `ATT-009`
("Who records attendance and when?"). It is configurable through the permission
catalog and recorded in `docs/assumptions.md`.

### 5. Audit

Recording, correcting and clearing attendance write append-only audit rows with
target type `attendance_record` and actions `ATTENDANCE_RECORDED`,
`ATTENDANCE_UPDATED` and `ATTENDANCE_CLEARED`, including before/after values
(staff, date, status, remark).

### 6. Enterprise contract v1

The attendance contract change is breaking, so `docs/contracts/v1/attendance.schema.json`
is added and `v0` stays in place. v1 adds `id`, `status_label`, `remark`,
`recorded_by`, `recorded_at` and `updated_at`, and allows configured status codes
instead of a fixed enum. Approval from all three tracks is still required before
the PR merges.

### 7. Sheets and Excel are unchanged

Attendance is not added to duty arrangement sheets or the Excel export; decision
[0004](0004-phase-2-mwo-decisions.md) still applies.

### 8. The frontend never masks a fetch failure

If `GET /api/attendance` fails, the roster shows "Attendance unavailable" rather
than an empty badge layer, because no badge means `NOT_RECORDED`. If the status
catalog fails to load, admin recording is disabled and a notice is shown.

## Consequences

- `ATT-001` to `ATT-007` move to `IMPLEMENTED` in `docs/rules.md`.
- `ATT-008` (absence affecting staffing goes to admin review), `ATT-009`
  (who records attendance and when), `ATT-010` (partial attendance, late arrival,
  `CH`) and `ATT-011` (approved-leave state) remain open or partially implemented.
- `GET /api/attendance?month=YYYY-MM` returns only stored records. A day with no
  record is absent from the response.
- Running `db:seed` after applying the migration is required to load the new
  permissions and status catalog.
