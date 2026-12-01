# Agent instructions

Project: MWO Mumbai duty roster system. Read `README.md` and `docs/rules.md` before starting.
These instructions apply to every coding agent and every person on the team.

## Workflow

- Work on one GitHub issue at a time. Read it with `gh issue view <number>`.
- Create a branch named `<track letter>/<topic>` (for example `a/roster-api`). Never commit to `main`.
- Stay inside your track's folder: A is `services/api`, B is `apps/web`, C is `solver`.
- Shared folders (`docs/contracts`, `seed`, `.github`) change only if the issue says so. Mention it in the PR description.
- One issue per pull request, ideally under about 300 changed lines. Open it as a draft until CI passes.
- Commit messages: `<track>: <what changed>`, for example `a: add roster month endpoint`.

## Rules and data

- The Confirmed table in `docs/rules.md` is the only source of operational rules.
- Do not invent rules. This includes minimum staffing, rest rules, what a batch is, and what "M/N" and "-" mean.
  If a rule is needed and not confirmed: write the assumption in `docs/assumptions.md`, make it configurable,
  and say so in the PR description.
- The system suggests and the admin approves. Nothing is sent to staff, and the live roster is not changed,
  without an explicit approval step.
- Do not add real staff data outside `seed/`. Never commit secrets; use `.env` (git-ignored) and update `.env.example`.

## Quality

- Add tests for new logic. Use `seed/sample_duty_arrangements.json` as fixtures where relevant.
- Run the tests before saying a task is done.
- Follow the formats in `docs/contracts`. If a contract has to change, stop and propose the change in a
  separate pull request that touches only that file.
- In the PR description: what changed, how you verified it, and any open questions or assumptions.
