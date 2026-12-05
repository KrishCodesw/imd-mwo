# apps/web — Track B

Owner: Bhummi

Next.js frontend for the MWO Duty Roster System.

## Stack

- Next.js App Router
- TypeScript with strict checks
- React
- ESLint
- Existing custom CSS

## Routes

| Route | Purpose |
|---|---|
| `/` | Redirects to the admin login screen |
| `/login` | Admin login interface |
| `/roster` | Batch-wise monthly roster and date-wise M, E and N duty display |

The login form validates input and is ready for a future admin authentication
endpoint. It does not perform authentication in this build. The roster
interface can be opened directly at `/roster`.

## Preview data

The roster screens use the illustrative data in `src/data/`. This data is not
the live MWO roster and does not define confirmed staff-batch relationships or
operational duty rules. It exists only to demonstrate the interface.

## Local development

Run these commands from the repository root:

```bash
npm install
npm run dev:web
```

Open `http://localhost:3000`. The login screen is at `/login` and the roster
preview is at `/roster`.

Useful checks:

```bash
npm run lint:web
npm run typecheck:web
npm run build:web
```

## Scope

- Admin login UI only; no real authentication yet.
- Batch-wise monthly roster grid with monthly controls and horizontal scrolling.
- Date-wise duty display with M, E and N columns, official names and designations.
- No dashboard, analytics, attendance, leave management or scheduling logic.
- No backend API integration in this build.
