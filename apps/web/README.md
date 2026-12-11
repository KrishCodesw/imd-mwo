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
| `/account` | Signed-in account details and active session management |

`/roster` and `/account` require a session. Unauthenticated visitors are sent to
`/login`, and a returning browser is signed in automatically from its refresh
cookie.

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
- **Roles:** admins get the staged edit flow; employees get read-only access to
  the roster.

## Data source

The roster screens fetch live data from the Fastify API at
`NEXT_PUBLIC_API_BASE_URL` (for example `http://localhost:4000`). Every roster
request is authenticated. The illustrative mock data in `src/data/` is not used
in the active roster path.

The API must allow the frontend origin through `CORS_ORIGIN`. Cookies are sent
with credentials, so the frontend and API must be same-site (for example both on
`localhost`) or deployed behind the same site.

## Write operations (staged draft flow, admin only)

The roster UI supports create, update, and delete through a draft workflow for
users with the `roster:write` permission:

1. Toggle **Edit mode** on the roster page.
2. Click any duty cell → choose a duty code chip (`M`, `E`, `N`, `OFF`) or delete (`✕`).
3. Changes stage as **amber** pending items and appear in the **Draft Bar** side panel.
4. Click **Submit changes** to write all staged entries to the Fastify API at once.
5. An **Undo** toast appears for 5 seconds after submit.
6. Drafts persist to `localStorage` (24-hour TTL, per month) so they survive refreshes.
7. Nothing is written to the API until you explicitly submit; nothing is shown as live until submitted.

## Local development

Run these commands from the repository root:

```bash
npm install
npm run dev:web
```

Open `http://localhost:3000`. The login screen is at `/login` and the roster
preview is at `/roster`.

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
- No public registration, password reset or MFA.
- No dashboard, analytics, attendance, leave management or scheduling logic.
