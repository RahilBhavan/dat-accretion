#!/usr/bin/env bash
# Usage: supersede_prs.sh <new branch>
# The refresh runs every weekday. A refresh PR that did not merge would otherwise be joined by another one the next
# day. This closes the older open PRs this workflow opened (author github-actions, head refresh/<date>[-<run>] in this
# repository, base main) with a comment; their branches stay, in case a person pushed to one.
set -euo pipefail
new=$1
gh pr list --state open --limit 100 --json number,headRefName,baseRefName,isCrossRepository,author \
  --jq '.[] | select(.headRefName | test("^refresh/[0-9]{4}-[0-9]{2}-[0-9]{2}(-[0-9]+)?$"))
    | select(.author.login == "app/github-actions" and .baseRefName == "main" and (.isCrossRepository | not)) | "\(.number) \(.headRefName)"' |
while read -r n branch; do
  [ "$branch" = "$new" ] && continue
  gh pr close "$n" --comment "Superseded by the refresh on $new, which rebuilds from the same filings and later ones." </dev/null
  echo "superseded: closed PR #$n ($branch)"
done
