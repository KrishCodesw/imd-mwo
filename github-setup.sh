#!/usr/bin/env bash
# Creates labels, milestones M0-M5, one issue per person per phase, and branch protection.
# Needs the GitHub CLI (gh), logged in with `gh auth login`. Run after the repo exists and
# after scaffold.sh has been pushed. Run from inside the cloned repo.
# Usage: bash github-setup.sh <github-handle-A> <github-handle-B> <github-handle-C>
set -uo pipefail

A="${1:?usage: bash github-setup.sh <handleA> <handleB> <handleC>}"
B="${2:?usage: bash github-setup.sh <handleA> <handleB> <handleC>}"
C="${3:?usage: bash github-setup.sh <handleA> <handleB> <handleC>}"

REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
echo "Setting up $REPO"

# Labels
gh label create track-a --color 1b6a8a --description "Roster and Ledger" --force
gh label create track-b --color 2e7d32 --description "Web App" --force
gh label create track-c --color 8e24aa --description "Rules and Cover Engine" --force
gh label create blocked --color b3261e --description "Waiting on a rule or another person" --force

# Milestones (one per phase). Re-running creates duplicates, so run once.
ms() { gh api "repos/$REPO/milestones" -f title="$1" -f description="$2" > /dev/null && echo "milestone: $1"; }
ms "M0 Foundations" "Everyone can run the project locally, CI passes, rules listed in docs/rules.md"
ms "M1 Roster MVP" "Admin logs in, sees a generated month, edits cells; public page shows the same data"
ms "M2 Leave and attendance" "Leave updates the roster; generated sheet reproduces the sample leave rows"
ms "M3 Cover suggestions" "A leave creates a gap, the solver proposes cover, approval updates roster, sheet and ledger"
ms "M4 Notifications and AI" "Approved cover sends the right messages and each is logged"
ms "M5 Pilot and hardening" "Pilot runs in parallel with Excel, differences are logged"

# Issues: title (with points), label, milestone, assignee
mk() { gh issue create --title "$1" --label "$2" --milestone "$3" --assignee "$4" \
  --body "Part of the team plan. Done when it is merged to main, CI is green, tests are added, and docs or contracts are updated if they changed." > /dev/null && echo "issue: $1"; }

M="M0 Foundations"
mk "[5] Rules discovery: admin questions, docs/rules.md, assumptions, schema draft" track-a "$M" "$A"
mk "[5] Repo conventions, Docker Compose local setup, README steps" track-b "$M" "$B"
mk "[5] CI, seed script, JSON contracts" track-c "$M" "$C"

M="M1 Roster MVP"
mk "[8] Roster generation service, roster API, unit tests" track-a "$M" "$A"
mk "[8] Admin login, app shell, roster grid with dropdown edits" track-b "$M" "$B"
mk "[8] Validation module (5) and public display page (3)" track-c "$M" "$C"

M="M2 Leave and attendance"
mk "[8] Leave model, types, approval status, balances, API" track-a "$M" "$A"
mk "[8] Attendance page, leave form, leave calendar" track-b "$M" "$B"
mk "[8] Duty arrangement sheet generator and audit log" track-c "$M" "$C"

M="M3 Cover suggestions"
mk "[8] Swap ledger and mutual swap detection" track-a "$M" "$A"
mk "[8] Suggestion screen: proposals, reasons, approve, reject, edit" track-b "$M" "$B"
mk "[8] Cover solver: greedy v1, constraint solver v2" track-c "$M" "$C"

M="M4 Notifications and AI"
mk "[6] Notification service, delivery log, retries" track-a "$M" "$A"
mk "[6] Staff view My duties and in-app inbox" track-b "$M" "$B"
mk "[6] AI layer: message drafting and leave remark parsing" track-c "$M" "$C"

M="M5 Pilot and hardening"
mk "[6] Excel import and export, backups, permissions, backend tests" track-a "$M" "$A"
mk "[6] UI polish, accessibility, English and Hindi, usability session" track-b "$M" "$B"
mk "[6] Deployment, monitoring, parallel-run comparison script, user guide" track-c "$M" "$C"

# Branch protection: require a pull request with one approval. May need a paid plan on private repos.
gh api -X PUT "repos/$REPO/branches/main/protection" --input - > /dev/null <<'JSON' \
  && echo "branch protection on main enabled" \
  || echo "Branch protection skipped (needs admin rights, or a paid plan for private repos). Set it in Settings > Branches."
{
  "required_status_checks": null,
  "enforce_admins": false,
  "required_pull_request_reviews": {"required_approving_review_count": 1},
  "restrictions": null
}
JSON

echo "Done."
