# Team ownership

The project has three work tracks.

| Track | Owner | Primary folder | Responsibility |
|---|---|---|---|
| A | Krish | `services/api` | Fastify API, PostgreSQL, Prisma, Zod, API contracts and Phase 0 coordination |
| B | Bhummi | `apps/web` | Next.js frontend, roster grid, attendance, leave UI and staff dashboard |
| C | Yash | `solver` | Duty validation, cover optimisation and OR-Tools proof of concept |

## Shared work

- `docs/rules.md`, `docs/assumptions.md` and `docs/admin-questions.md`: Track A leads rule discovery. All tracks review rules that affect their work.
- `docs/contracts/`: all tracks review changes. A contract change needs approval from A, B and C.
- `seed/`: all tracks may propose changes. Do not add real staff data outside this folder.
- `.github/`: shared CI changes must be stated in the pull request.

## Review rotation

- Track A reviews Track B.
- Track B reviews Track C.
- Track C reviews Track A.

Each pull request needs one review from another track. The review must check scope, tests, contracts and documentation.
