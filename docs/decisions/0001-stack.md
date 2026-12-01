# 0001: Technology stack

Status: accepted  
Date: 2026-12-01

## Decision

The project uses TypeScript for the frontend, backend and solver integration.

| Layer | Selected technology |
|---|---|
| Frontend | Next.js + TypeScript |
| Backend | Fastify + TypeScript |
| Database | PostgreSQL |
| ORM and migrations | Prisma |
| Request and data validation | Zod |
| API documentation | OpenAPI using Fastify Swagger |
| Solver | Google OR-Tools CP-SAT |
| Solver integration | TypeScript proof of concept using `@ortools-node/cp-sat` |
| Tests | Vitest |
| Local services | Docker Compose |
| CI/CD | GitHub Actions |
| Package manager | npm workspaces |

## Implementation notes

- Keep application code in TypeScript.
- Use Prisma for database access and migrations. Do not create application tables from the draft SQL until Track A has reviewed the model against confirmed MWO rules.
- Use Zod at API boundaries. Publish the API contract through OpenAPI.
- Keep solver input and output behind the contracts in `docs/contracts/`.
- Track C must test `@ortools-node/cp-sat` before it becomes the production solver integration. Test package maturity, supported constraints, Node.js compatibility, Windows development and Linux deployment.
- Use Vitest for unit and integration tests across the TypeScript codebase.
- Docker Compose provides local PostgreSQL. GitHub Actions runs the project checks.

## Not decided by this record

Hosting, notification channel and any IMD integration remain open. Track A must confirm these with the MWO admin. See question 9 and question 10 in `docs/rules.md`.
