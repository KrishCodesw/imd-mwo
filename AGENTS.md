# Agent instructions

Project: MWO Mumbai duty roster system. Read `README.md`, `docs/rules.md` and `docs/team-ownership.md` before starting.

## Team and tracks

- Track A — Krish: `services/api`.
- Track B — Bhummi: `apps/web`.
- Track C — Yash: `solver`.

These folder boundaries apply to feature work. Shared files may change only when the issue or task explicitly includes them.

## Workflow

- **Never open a pull request. Not a draft one either.** Build the branch, run the checks, report where it is, and stop. The maintainer tests the branch locally first and then asks for a pull request. Only after that explicit request may a pull request be opened.
- Work on one GitHub issue at a time. Read the issue before making changes.
- Create a branch named `<track letter>/<topic>`. Never commit to `main`.
- Stay inside your track's folder for feature work.
- Shared folders (`docs/contracts`, `seed`, `.github`) change only if the issue says so. Mention shared changes in the pull request description.
- Keep pull requests focused. When the maintainer does ask for a pull request, open a draft while work or checks remain.
- Commit messages use `<track>: <what changed>`, for example `a: add roster month endpoint`.
- Every pull request needs one review from another track. Rotation: A reviews B, B reviews C, C reviews A.
- Contract changes need approval from all three tracks.

## Rules and data

- The Confirmed table in `docs/rules.md` is the only source of operational rules.
- Do not invent rules. This includes minimum staffing, rest rules, what a batch is, and what "M/N" and "-" mean.
- If a rule is needed and not confirmed, record the assumption in `docs/assumptions.md`, make it configurable and state it in the pull request.
- The system suggests. The admin approves. Do not change the live roster or notify staff without explicit approval.
- Do not add real staff data outside `seed/`. Never commit secrets. Use `.env` and update `.env.example`.

## Quality

- Add tests for new logic. Use `seed/sample_duty_arrangements.json` as a fixture where relevant.
- Run the tests before saying a task is done.
- Use the formats in `docs/contracts/`.
- In the pull request, state what changed, how you verified it and any open questions or assumptions.
