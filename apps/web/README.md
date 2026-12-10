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
| `/` | Redirects to the admin login screen |
| `/login` | Admin login interface |
| `/roster` | Monthly duty roster grid and date-wise duty display (read + staged write) |

The login form validates input and is ready for a future admin authentication
endpoint. It does not perform authentication in this build. The roster
interface can be opened directly at `/roster`.

## Data source

The roster screens fetch live data from the Fastify API at
`NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:4000`). The illustrative
mock data in `src/data/` is no longer used in the active roster path.

## Write operations (staged draft flow)

The roster UI supports create, update, and delete through a draft workflow:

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
npm run build:web
```

## Scope

- Admin login UI only; no real authentication yet.
- Monthly roster grid with monthly controls and horizontal scrolling.
- Date-wise duty display grouped by location (MWO / Juhu).
- Staged write operations (create, update, delete) with draft review and undo.
- No dashboard, analytics, attendance, leave management or scheduling logic.
