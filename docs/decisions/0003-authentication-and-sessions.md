# 0003: Authentication, roles and sessions

Status: accepted
Date: 2026-12-10

## Context

The API previously had no authentication boundary. The roster write endpoints accepted
any request, and the frontend login form was not connected to the API. The next phase
needs an admin and employee sign-in that can be enforced by the API, survives an API
restart, and can be extended later (for example to magic links or an identity provider)
without changing the roster contracts.

The project only has two roles today: an administrator who can change the live roster,
and an employee who can read rosters and their own staff roster. The system still
suggests changes and the admin approves them.

## Decision

### Credentials

- Email and password are the only credentials implemented in this phase.
- Passwords are hashed with Node's built-in `scrypt`, using a per-password random salt
  and an algorithm-tagged string (`scrypt$N=...,r=...,p=...$salt$hash`). Parameters are
  configuration and are raised in production.
- Accounts are seeded from environment variables. There is no public registration.
- Password checks use a dummy hash for unknown emails so that a failed login takes a
  similar amount of time whether or not the email exists.

### Tokens and cookies

- The access token is a short-lived HS256 JWT. It carries `sub`, `sid` and `role`, plus
  standard issuer, audience and expiry claims.
- The browser keeps the access token in memory. It is never written to
  `localStorage` or `sessionStorage`.
- The refresh token is an opaque random value. Only its SHA-256 hash is stored in
  PostgreSQL.
- The refresh token is sent in an `HttpOnly`, `SameSite=Lax` cookie, scoped to
  `/api/auth`, and marked `Secure` in production. JavaScript cannot read it.
- Access tokens are checked against the database session on every authenticated
  request. Revoking a session therefore takes effect immediately, even before the
  access token expires.
- Refresh tokens rotate on every use. A token family is kept in the database; reusing
  an already-rotated token revokes the whole family and returns an error. Logout
  revokes the family. Sessions survive an API restart because they live in PostgreSQL.

### Roles and permissions

Roles and permissions are stored relationally:

- `Role` (`ADMIN`, `EMPLOYEE`)
- `Permission` (for example `roster:read`, `roster:write`, `staff:read:self`)
- `RolePermission` join table
- `User.roleKey` references `Role`

A reusable Fastify guard authenticates the access token and session, loads the user and
role from the database, and exposes `request.auth`. Route handlers then require a
permission. The roster endpoints are authenticated:

| Route | Permission |
|---|---|
| `GET /api/rosters/:month` | `roster:read` |
| `GET /api/staff/:staffId/roster` | `staff:read` or `staff:read:self` for the linked staff id |
| `POST`, `PATCH`, `DELETE` roster entries | `roster:write` |

An employee can read their own staff roster when `User.staffId` is linked to a staff
record. They cannot write roster entries.

### Endpoints

| Method | Path | Access |
|---|---|---|
| POST | `/api/auth/login` | Public, rate limited |
| POST | `/api/auth/refresh` | Refresh cookie |
| POST | `/api/auth/logout` | Public/idempotent, revokes the refresh family |
| POST | `/api/auth/logout-all` | Bearer token |
| GET | `/api/auth/me` | Bearer token |
| GET | `/api/auth/sessions` | Bearer token, own sessions |
| DELETE | `/api/auth/sessions/:sessionId` | Bearer token, own sessions |

The response shape is published in `docs/contracts/auth.schema.json`. JSON fields use
snake_case to match the existing roster contracts.

### Frontend integration

- `/login` calls the login endpoint and keeps the returned access token in module
  memory. The refresh token stays in the HttpOnly cookie.
- `AuthProvider` attempts one refresh on load, so a returning browser is signed in
  without re-entering credentials.
- Authenticated requests send `credentials: "include"` and `Authorization: Bearer`.
  A single `401` triggers one refresh and a retry; a failed refresh clears the local
  session and redirects to `/login`.
- `/roster` and `/account` are gated in the client. The gate is a user-experience
  control; the API guard remains the security boundary.
- `/account` lists active sessions, revokes individual sessions and signs out of every
  session.
- Roster write controls are shown only when the user has `roster:write`. Employees see
  a read-only roster.

### Browser and security controls

- CORS allows only configured origins and sends credentials.
- Cookie-authenticated endpoints reject requests whose `Origin`/`Referer` is not an
  allowed origin. This is the CSRF control for this cookie design.
- Login is rate limited. Limits are configuration, not fixed business rules.
- Request logging redacts `Authorization`, `Cookie` and `Set-Cookie` headers.
- Login and refresh responses use `Cache-Control: no-store`.

## Why not a different approach

| Alternative | Why not now |
|---|---|
| Access token in `localStorage` | Readable by any script on the page; a refresh token there would be long lived. |
| Access token in an HttpOnly cookie | Would require CSRF tokens on every mutating request and makes the API harder for non-browser clients. |
| Server-side session id in a cookie only | Simple, but the project wants a short-lived bearer token for API clients and future integrations. |
| Magic link now | The user explicitly deferred it. The modular auth service leaves room to add another strategy later. |
| Static role claim in the JWT only | A role change or deactivation would not take effect until the token expires. The database session check closes that gap. |

## Consequences

- Every authenticated request costs one session lookup and one user/role lookup. This is
  acceptable at the current scale and can be cached later.
- The frontend now logs in, keeps the access token in memory, sends credentials and
  refreshes on a 401. Client-side route gates improve the experience but do not replace
  the API guards.
- Seeding now requires `SEED_ADMIN_*` and `SEED_EMPLOYEE_*` environment variables. There
  are no hard-coded credentials.
- `docs/contracts/auth.schema.json` is a contract change and needs approval from Tracks
  A, B and C.

## Open questions

- Should employee accounts be linked to a staff record by an admin screen, or only by
  seed/configuration for now?
- Should a future admin endpoint expose all users and sessions, or remain
  self-service until user management is designed?
- What password policy and session lifetime should MWO approve? The defaults here are
  technical starting points and are configurable.
