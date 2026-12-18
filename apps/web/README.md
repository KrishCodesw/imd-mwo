# apps/web — Track B

Owner: Bhummi

Next.js frontend for the MWO Duty Roster System.

## Stack

- Next.js App Router
- TypeScript with strict checks
- React
- ESLint
- Existing custom CSS
- Noto Sans font (loaded from Google Fonts)

## Routes

| Route | Purpose |
|---|---|
| `/` | Redirects to the login screen |
| `/login` | Email and password sign-in |
| `/roster` | Monthly duty roster grid and date-wise duty display (read + admin writes) |
| `/leave` | Leave calendar (month / week / day views) with approved and pending leave |
| `/leave/requests` | Submit and review this account's leave requests |
| `/account` | Signed-in account details and active session management |

`/roster`, `/leave`, `/leave/requests` and `/account` require a session.
Unauthenticated visitors are sent to `/login`, and a returning browser is signed
in automatically from its refresh cookie.

## Authentication and sessions

The frontend uses the API auth contract in `docs/contracts/auth.schema.json`.

- **Login:** `POST /api/auth/login` with the seeded email and password. The API
  returns a short-lived access token and sets an HttpOnly refresh cookie.
- **Access token:** held in module memory only (never `localStorage`). A page
  reload restores the session with `POST /api/auth/refresh`.
- **API calls:** roster requests send `Authorization: Bearer <token>` and
  `credentials: "include"`. A `401` triggers one refresh and a retry; a failed
  refresh clears the session and returns the user to `/login`.
- **Logout:** `POST /api/auth/logout` revokes the current session and clears the
  cookie.
- **Session management:** `/account` lists active sessions from
  `GET /api/auth/sessions`, can revoke another session and can call
  `POST /api/auth/logout-all`.
- **Roles:** admins get the staged roster edit flow, every leave record in the
  calendar, approve/reject, and can record attendance. Employees get read-only
  roster access, their own leave history, can create and cancel their own
  requests, and read attendance badges. The UI checks `roster:write`,
  `leave:write`, `leave:approve` and `attendance:write`; the API remains the
  authority.

## Data source

The roster screens fetch live data from the Fastify API at
`NEXT_PUBLIC_API_BASE_URL` (for example `http://localhost:4000`). Every roster
and leave request is authenticated. The illustrative mock data in `src/data/` is
not used in any active screen.

The API must allow the frontend origin through `CORS_ORIGIN`. Cookies are sent
with credentials, so the frontend and API must be same-site (for example both on
`localhost`) or deployed behind the same site.

## Write operations (staged draft flow, admin only)

The roster UI supports create, update, and delete through a draft workflow for
users with the `roster:write` permission:

1. Toggle **Edit mode** on the roster page.
2. Use **Edit** on an existing entry to change or delete it. Use **+ Add** to add another entry and select its location.
3. Changes stage as **amber** pending items and appear in the **Draft Bar** side panel.
4. Click **Submit changes** to send staged entries to the Fastify API in order. If one request fails, confirmed successful actions are removed from the draft. The failed and later actions remain for review.
5. An **Undo** toast appears for 5 seconds after submit.
6. Drafts persist to `localStorage` (24-hour TTL, per month) so they survive refreshes.
7. The grid displays every entry returned for a staff member and date, including separate location entries.

The UI offers the project-approved source codes `M`, `E`, `N`, `M/N`, `-`, `OFF`, `MJ`, `EJ` and `D1`. It preserves these codes as written. It does not infer new shift meanings or timings from them.

## Leave calendar and requests

The leave screens use the existing Fastify leave API. They never use mock data.

- **Access by role:** employees see Duty roster, Leave calendar and My leave.
  Administrators see Duty roster and Leave calendar; My leave appears only when
  the admin is linked to a staff record and holds `leave:write`. The
  `/leave/requests` route enforces the same rule, and approvals happen from the
  leave calendar detail.
- **Calendar (`/leave`):** month, week and day views. Type and status filters are
  applied in the browser. Today navigation, weekend shading and a status legend
  are included. The toolbar, grid and legend stay visible when the API fails; the
  error is shown inline with a retry action instead of replacing the calendar.
  Selecting an event opens a detail drawer.
- **Detail:** shows the staff name, leave type, status, date, calendar-day count,
  reason, applied date, decision timeline and vacated duty. It does not calculate
  leave balances or entitlements.
- **My leave (`/leave/requests`):** creates a draft request and submits it. The
  history lists the account's own requests and shows draft, pending, approved,
  rejected and cancelled statuses. Pending and approved requests can be
  cancelled. A create that succeeds but fails to submit remains a draft with a
  retry action.
- **Approval:** users with `leave:approve` can approve or reject a pending
  request from the detail drawer. Errors are surfaced for `INVALID_TRANSITION`
  and `AMBIGUOUS_VACATED_DUTY`. Approval records the vacated duty; it does not
  change the roster.
- **Roster overlay:** approved leave from `GET /api/leave/blocks?month=YYYY-MM`
  is shown beside the duty code in the monthly grid, date-wise board and mobile
  day agenda. Duty codes are never replaced or hidden, and leave reasons are
  never shown on the roster. Pending leave is excluded.
- **Drafts:** unsubmitted draft requests appear only in **My leave**. They are
  excluded from the shared leave calendar.

### Leave limitations (Track A dependencies)

The current API and `docs/contracts/leave.schema.json` support one date per leave
request. The following are intentionally not implemented yet:

- **Multi-day leave:** the end-date control is fixed to the start date, and the
  API/contract need an `end_date` change approved by all three tracks.
- **Staff filter:** there is no `GET /api/staff` list endpoint. The calendar
  filters by type and status only.
- **Rejection reason:** `POST /api/leave/:id/reject` accepts no reason body, so
  the UI does not collect one.
- **Designation:** the leave response includes the staff name but no
  designation, so the detail view omits it.

## Attendance in the roster

Attendance is read from `GET /api/attendance?month=YYYY-MM` and shown as a compact
badge under the duty code on the monthly grid, date-wise board and mobile agenda.
Duty codes and approved-leave markers are never replaced or hidden.

- **Not recorded is not a badge:** a day with no record shows nothing; the UI never
  invents "Present".
- **Configurable statuses:** labels come from `GET /api/attendance/statuses`. The
  seeded defaults are Present, Absent and Leave.
- **Admin recording:** users with `attendance:write` can open the attendance
  badge (or the `+ Attendance` control) to record, correct or clear attendance.
  Saves call `PUT /api/attendance` and `DELETE /api/attendance/:staffId/:date`
  immediately and do not use the roster draft flow.
- **Unavailable is visible:** if attendance fails to load, the roster shows
  "Attendance unavailable". If statuses fail to load, admin recording is disabled
  with a notice.
- **Separate from leave and sheets:** approved leave keeps its own marker, and
  attendance is not part of duty sheets or the Excel export.

See `docs/decisions/0005-attendance.md` and `docs/contracts/v1/attendance.schema.json`.

## Local development

Run these commands from the repository root:

```bash
npm install
npm run dev:web
```

Open `http://localhost:3000`. The login screen is at `/login`, the roster is at
`/roster`, and the leave screens are at `/leave` and `/leave/requests`.

The API must be running (`npm run dev:api` from the repo root) for roster data
to load. Ensure `NEXT_PUBLIC_API_BASE_URL` is set in root `.env`.

Useful checks:

```bash
npm run lint:web
npm run typecheck:web
npm run test:web
npm run build:web
```

Seed accounts come from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` and
`SEED_EMPLOYEE_EMAIL` / `SEED_EMPLOYEE_PASSWORD` in the root `.env`.

## Scope

- Email and password sign-in against the API.
- In-memory access token, cookie-backed refresh and session revocation.
- Monthly roster grid with monthly controls and horizontal scrolling.
- Date-wise duty display grouped by location (MWO / Juhu).
- Staged write operations (create, update, delete) for admins, with draft
  review and undo.
- Leave calendar (month / week / day), leave request form and own leave history.
- Admin approve/reject from the leave detail view.
- Approved leave markers on the roster without changing duty codes.
- No public registration, password reset or MFA.
- No dashboard, analytics, attendance recording or scheduling logic.
