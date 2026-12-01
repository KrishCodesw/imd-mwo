# services/api — Track A

Owner: Krish

Backend service for roster, leave, attendance, cover and notifications.

## Stack

- Fastify + TypeScript
- PostgreSQL + Prisma
- Zod for input and data validation
- OpenAPI documentation through Fastify Swagger
- Vitest for tests

## Phase 0 scope

1. Create the Fastify TypeScript service.
2. Add configuration and environment validation.
3. Add a health endpoint.
4. Connect Prisma to the local PostgreSQL service.
5. Define API contracts with Track B and Track C.
6. Add API tests and OpenAPI output.

Do not implement roster generation or solver rules until the required MWO rules are confirmed in `docs/rules.md`.

The SQL in `docs/schema/schema.draft.sql` is a draft. Review it against confirmed rules before creating Prisma migrations.
