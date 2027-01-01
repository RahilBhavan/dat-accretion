#!/usr/bin/env bash
# Usage: supersede_prs.sh <new branch>
# The refresh runs every weekday. A refresh PR that did not merge would otherwise be joined by another one the next
# day. This closes the older open PRs this workflow opened (author github-actions, head refresh/<date>[-<run>] in this
# repository, base main) with a comment; their branches stay, in case a person pushed to one.
set -euo pipefail
new=$1
# Complete pagination before changing the set of open PRs.
candidates=$(gh api --paginate 'repos/{owner}/{repo}/pulls?state=open&base=main&per_page=100' \
  --jq '.[] | select(.head.ref | test("^refresh/[0-9]{4}-[0-9]{2}-[0-9]{2}(-[0-9]+)?$"))
    | select(.user.login == "github-actions[bot]" and .base.ref == "main"
      and .base.repo.id != null and .head.repo.id == .base.repo.id) | "\(.number) \(.head.ref)"')
while read -r n branch; do
  [ -n "$n" ] || continue
  [ "$branch" = "$new" ] && continue
  gh pr close "$n" --comment "Superseded by the refresh on $new, which rebuilds from the same filings and later ones." </dev/null
  echo "superseded: closed PR #$n ($branch)"
done <<< "$candidates"
