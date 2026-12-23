#!/usr/bin/env bash
# Usage: resolve_issue.sh <exact title> <body line>
# The counterpart of alert_issue.sh: after a run succeeds, close every open issue whose title is exactly <title>,
# with a comment linking the run. Without this, a fixed failure leaves its alert open and every later reader
# (and the project monitor) still sees the job as broken. Same listing as alert_issue.sh; pull requests are skipped.
set -euo pipefail
title=$1 body=$2
repo=${GH_REPO:-${GITHUB_REPOSITORY:-'{owner}/{repo}'}}
ns=$(gh api --paginate "repos/$repo/issues?state=open&per_page=100" \
       | jq -rs --arg t "$title" 'add // [] | map(select((.pull_request | not) and .title == $t)) | sort_by(.number) | .[].number')
if [ -z "$ns" ]; then
  echo "resolve: no open issue titled '$title'"
  exit 0
fi
for n in $ns; do
  gh issue close "$n" --comment "Passed again: $body"
  echo "resolve: closed issue #$n ($title)"
done
