# services/api — Track A

Owner: Krish

Fastify API for the MWO roster application.

## Stack

- Fastify + TypeScript
- PostgreSQL + Prisma
- Zod request validation
- OpenAPI documentation through Fastify Swagger
- Vitest

## Setup

From the repository root:

```sh
npm install
cp .env.example .env
docker compose up -d db
npm run prisma:generate --workspace @imd-mwo/api
npm run prisma:migrate:deploy --workspace @imd-mwo/api
npm run db:seed --workspace @imd-mwo/api
npm run dev:api
```

Set `DATABASE_URL` in the repository-root `.env` file. The Prisma migration and seed scripts load this file from the workspace directory. Node.js 22.11 or later is required for `--env-file`. Do not use the sample credentials in a shared or production environment.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | API liveness |
| GET | `/api/rosters/:month` | Read a month roster |
| GET | `/api/staff/:staffId/roster?month=YYYY-MM` | Read one staff member's month roster |
| POST | `/api/rosters/:month/entries` | Add an override entry |
| PATCH | `/api/rosters/:month/entries/:entryId` | Update an entry |
| DELETE | `/api/rosters/:month/entries/:entryId` | Delete an entry |

Interactive API documentation is available at `/docs`.

## PostgreSQL integration tests

Use a separate test database. Set `TEST_DATABASE_URL` to a PostgreSQL URL whose database name contains a `test` segment, for example `roster_test`. For the local Docker database, create it once with `docker compose exec db createdb -U roster roster_test`. The integration test runs `prisma migrate deploy` and the seed routine against that database. It also creates and deletes a test roster entry.

```sh
TEST_DATABASE_URL="postgresql://roster:change-me@localhost:5432/roster_test?schema=public" npm run test:api:integration
```

Do not point `TEST_DATABASE_URL` at a development or production database.

## Validation and rule boundaries

The API validates month and ISO date formats, required fields, known staff records, and that an entry date belongs to the requested month. It does not enforce duty-code meanings, shift timings, staffing levels, designation eligibility, rest periods, leave policy, or approval rules.

Those operational rules remain unconfirmed in Issue #1. Do not add fixed business validation until the MWO team confirms the rules and the team updates the approved contract.

The roster contract is still a draft. This implementation follows its current field shape for development and remains subject to approval by Tracks A, B and C.

## Security boundary

The write endpoints are not an authentication system. Do not expose this API to an untrusted network or use it for production admin access until the project adds and tests an agreed authentication and authorization mechanism.

## Checks

```sh
npm run prisma:validate --workspace @imd-mwo/api
npm run typecheck:api
npm run lint:api
npm run test:api
npm run build:api
```
