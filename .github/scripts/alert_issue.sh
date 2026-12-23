#!/usr/bin/env bash
# Usage: alert_issue.sh <exact title> <body line> [if-missing]
# With if-missing, an issue that is already open gets no comment.
# One open issue per title: comment on the open issue whose title is exactly <title>, else open one.
# Pages through every open issue instead of using search: the search index lags, so two quick failures could both miss,
# and a fixed --limit would miss an issue beyond it. Pull requests (which the issues API also returns) are skipped.
set -euo pipefail
title=$1 body=$2 mode=${3:-}
repo=${GH_REPO:-${GITHUB_REPOSITORY:-'{owner}/{repo}'}}
n=$(gh api --paginate "repos/$repo/issues?state=open&per_page=100" \
      | jq -rs --arg t "$title" 'add // [] | map(select((.pull_request | not) and .title == $t)) | sort_by(.number) | .[0].number // empty')
if [ -n "$n" ] && [ "$mode" = if-missing ]; then
  echo "alert: issue #$n ($title) is already open"
elif [ -n "$n" ]; then
  gh issue comment "$n" --body "Failed again: $body"
  echo "alert: commented on issue #$n ($title)"
else
  gh issue create --title "$title" --body "Run: $body"
  echo "alert: opened a new issue ($title)"
fi
