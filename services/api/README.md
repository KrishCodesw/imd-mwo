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

Set `DATABASE_URL` in the repository-root `.env` file. The Prisma migration and seed
scripts load this file from the workspace directory. Node.js 22.11 or later is required
for `--env-file`.

The seed reads the account credentials from `SEED_ADMIN_*` and `SEED_EMPLOYEE_*`. It
does not contain hard-coded passwords, and it refuses to run in production unless
`ALLOW_SEED=true`. Replace every sample value before using a shared environment.

## Endpoints

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | API liveness |
| POST | `/api/auth/login` | Public, rate limited | Sign in with email and password |
| POST | `/api/auth/refresh` | Refresh cookie | Rotate the session and issue a new access token |
| POST | `/api/auth/logout` | Public/idempotent | Revoke the current refresh family and clear the cookie |
| POST | `/api/auth/logout-all` | Bearer token | Revoke every session for the signed-in user |
| GET | `/api/auth/me` | Bearer token | Read the signed-in user |
| GET | `/api/auth/sessions` | Bearer token | List the signed-in user's active sessions |
| DELETE | `/api/auth/sessions/:sessionId` | Bearer token | Revoke one of the signed-in user's sessions |
| GET | `/api/rosters/:month` | `roster:read` | Read a month roster |
| GET | `/api/staff/:staffId/roster?month=YYYY-MM` | `staff:read`, or `staff:read:self` for the linked staff id | Read one staff member's month roster |
| POST | `/api/rosters/:month/entries` | `roster:write` | Add an override entry |
| PATCH | `/api/rosters/:month/entries/:entryId` | `roster:write` | Update an entry |
| DELETE | `/api/rosters/:month/entries/:entryId` | `roster:write` | Delete an entry |

Interactive API documentation is available at `/docs`. The bearer token is the
`access_token` returned by login or refresh.

The auth response contract is published in `docs/contracts/auth.schema.json`. Field
names are snake_case for consistency with the roster contracts.

## Authentication and sessions

- **Access token:** short-lived HS256 JWT (`Authorization: Bearer ...`). Keep it in
  frontend memory, not `localStorage`.
- **Refresh token:** opaque random value in an `HttpOnly`, `SameSite=Lax` cookie scoped
  to `/api/auth`. In production it is also `Secure`.
- **Storage:** only a SHA-256 hash of the refresh token is stored in PostgreSQL.
- **Rotation:** every successful refresh revokes the old token and issues a new one in
  the same family. Reusing an already-rotated token revokes the whole family.
- **Revocation:** logout revokes the family; access tokens are checked against the
  session row on every authenticated request, so revocation is immediate.
- **Persistence:** sessions live in PostgreSQL and survive an API restart.
- **CSRF:** cookie-authenticated login, refresh and logout requests with an
  `Origin`/`Referer` header must come from a configured `CORS_ORIGIN`.
- **Passwords:** Node `scrypt` with a per-password salt and algorithm-tagged hashes.

Relevant environment variables:

| Variable | Default | Notes |
|---|---|---|
| `ACCESS_TOKEN_SECRET` | required | At least 32 characters |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | 15 minutes |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Absolute session lifetime |
| `AUTH_REFRESH_COOKIE_NAME` | `mwo_refresh` | Cookie name |
| `COOKIE_SECURE` | production only | Must be true in production |
| `COOKIE_SAME_SITE` | `lax` | `none` requires secure cookies |
| `CORS_ORIGIN` | `http://localhost:3000` | Comma-separated allow list |
| `TRUST_PROXY` | `false` | Only enable behind a trusted reverse proxy |
| `LOGIN_RATE_LIMIT_MAX` | `10` | Per window and client address |
| `LOGIN_RATE_LIMIT_WINDOW_SECONDS` | `900` | |
| `PASSWORD_SCRYPT_N` / `_R` / `_P` | `32768` / `8` / `1` | Production requires `N >= 32768` |
| `SEED_ADMIN_EMAIL` / `_PASSWORD` / `_NAME` | required for seed | Administrator account |
| `SEED_EMPLOYEE_EMAIL` / `_PASSWORD` / `_NAME` | required for seed | Employee account |
| `SEED_EMPLOYEE_STAFF_ID` | optional | Links the employee to a staff record |
| `ALLOW_SEED` | unset | Must be `true` to seed when `NODE_ENV=production` |

The frontend is intentionally not integrated in this phase. It will need to send
credentials on auth requests, keep the access token in memory and call refresh on a
401. The existing frontend login form is unchanged.

## PostgreSQL integration tests

Use a separate test database. Set `TEST_DATABASE_URL` to a PostgreSQL URL whose database
name contains a `test` segment, for example `roster_test`. For the local Docker database,
create it once with `docker compose exec db createdb -U roster roster_test`. The
integration tests run `prisma migrate deploy` and the seed routine against that database.

```sh
TEST_DATABASE_URL="postgresql://roster:change-me@localhost:5432/roster_test?schema=public" npm run test:api:integration
```

Do not point `TEST_DATABASE_URL` at a development or production database. Integration
tests run sequentially because they share one database.

## Validation and rule boundaries

The API validates month and ISO date formats, required fields, known staff records, and
that an entry date belongs to the requested month. It does not enforce duty-code
meanings, shift timings, staffing levels, designation eligibility, rest periods, leave
policy, or approval rules.

Those operational rules remain unconfirmed in Issue #1. Do not add fixed business
validation until the MWO team confirms the rules and the team updates the approved
contract.

The roster contract is still a draft. This implementation follows its current field
shape for development and remains subject to approval by Tracks A, B and C.

## Security boundary

Authentication and role checks are implemented in the API. The system still suggests
changes and the admin approves them. This phase does not include password reset, email
delivery, multi-factor authentication, an admin user-management screen, or frontend
integration.

Before production, replace all sample secrets and credentials, serve the API over HTTPS,
review the session and password settings with MWO, and confirm the deployment origins.

## Checks

```sh
npm run prisma:validate --workspace @imd-mwo/api
npm run typecheck:api
npm run lint:api
npm run test:api
npm run build:api
```
