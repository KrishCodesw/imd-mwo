# apps/web — Track B

Owner: Bhummi

Next.js frontend for the MWO Duty Roster System.

## Stack

- Next.js App Router
- TypeScript with strict checks
- React
- ESLint

## Local development

Run these commands from the repository root:

```bash
npm install
npm run dev:web
```

Open `http://localhost:3000`.

Useful checks:

```bash
npm run lint:web
npm run typecheck:web
npm run build:web
```

## Phase 0 scope

- Review the scaffold and app layout.
- Build the first roster grid with the sample data in `seed/`.
- Use the shared API contracts in `docs/contracts/` when they are ready.
- Keep API integration behind a typed client.
- Do not add real staff data or invent operational duty rules in the UI.

This is a scaffold only. Authentication, live API calls and roster actions are not implemented yet.
