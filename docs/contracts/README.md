# Contracts

Formats shared between tracks. Draft versions. Changes need a pull request all three approve.

| Contract | Between | File |
|---|---|---|
| Solver input | A to C | `solver-input.schema.json` |
| Solver output | C to B | `solver-output.schema.json` |
| Roster API, leave record, sheet data | A to B and C | to be written in Phase 0 |

The Fastify API currently exposes only `GET /health`. It is a liveness endpoint and is not a roster API contract. Define roster and leave request/response schemas with Tracks B and C before adding those routes.
