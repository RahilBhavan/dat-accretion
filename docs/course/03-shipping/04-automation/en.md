# Running Itself: Cron, Refresh, Reanchor

> Four workflows keep the page current, and each stops for a person when it should.

**Type:** Build
**Files:** `.github/workflows/snapshot.yml`, `.github/workflows/refresh.yml`, `.github/workflows/pages.yml`, `.github/workflows/ci.yml`, `dat/refresh.py`, `dat/edgar.py`, `tests/test_refresh.py`, `tests/test_edgar.py`
**Prerequisites:** 03-03
**Time:** ~40 minutes

## Learning Objectives

- Say what each of the four workflows does, when it runs, and what it writes
- Trace `python -m dat.refresh` through its `INPUTS`, `MODEL` and `OUTPUTS` and give the meaning of exit codes 0, 1 and 2
- List the four conditions `refresh.yml` needs before it squash-merges a refresh PR
- Explain which EDGAR errors are retried and why the others fail at once

## The Problem

Strategy and BitMine file their weekly 8-Ks (current reports) on Mondays. Without automation, the page freezes at the last week someone ran by hand. Strategy's KPI API is worse: it returns only today's value, so a day with no saved snapshot is gone for good.

Automation brings its own failure modes. A job that merges bad data is worse than no job. A job that fails silently looks the same as one that works. And some updates must not run unattended: when a new 10-Q (quarterly report) arrives, the share and preferred anchors every week rolls from need a person to read them.

## The Concept

| workflow | trigger | does |
|---|---|---|
| `snapshot.yml` | daily 21:30 UTC | saves the KPI row to the `data` branch, then runs `check.py` and commits `check.json` |
| `refresh.yml` | weekdays 14:00 UTC | reruns the pipeline; when a filing changed the rows, opens a `refresh/<date>-<run>` PR and merges it when everything passes |
| `pages.yml` | push to `main`, a finished `snapshot` run, or by hand | builds the site with the latest `check.json` and deploys it only when its status is `pass` (PR #17). Since 2027-01-02 it deploys the data files, and each page forwards to dat.rahilbhavan.com |
| `ci.yml` | pull request, push to `main`, or by hand | `python -m pytest -q tests`; its job `tests` is the required check on `main` |

The `data` branch is append-only. The bot never force-pushes it, because a lost KPI row cannot be fetched again.

```mermaid
flowchart TD
  S[weekdays 14:00 UTC] --> R[python -m dat.refresh]
  R -->|exit 1| AL[alert issue]
  R -->|exit 0 or 2| PDF[memo PDF]
  PDF --> T[pytest]
  T --> C[check.py]
  C --> D{a filing changed the rows, or a hold changed?}
  D -->|no| END[done]
  D -->|yes| PR[open refresh PR]
  PR --> CI[dispatch ci.yml, wait]
  CI --> G{tests, check, CI pass?}
  G -->|yes| M[squash-merge, deploy Pages]
  G -->|no| AL
```

When the refresh exits 2, a firm is held at its last good week. The other firms still merge, the page names the held one, and an issue titled "Firm held back" asks a person to add the parser phrase or update the anchors (decision O15).

## Build It

### Step 1: Commit the KPI row first

In `snapshot.yml`, the order of steps is the design. The row is pushed before anything slow runs:

```yaml
      - name: fetch today's KPI row and raw JSON
        timeout-minutes: 3   # a stalled API fails this step (alert fires) instead of cancelling the job (no alert)
        run: python -m dat.snapshot_kpi _data/data
      - name: commit and push the KPI row first (append-only; never force-push, the API keeps no history)
        id: push_kpi
        working-directory: _data
        run: |
          git config user.name dat-bot
          git config user.email dat-bot@users.noreply.github.com
          git add data
          git commit -m "data: KPI snapshot $(date -u +%F)"
          git push origin data
```

The done check that follows has `timeout-minutes: 5` inside the job's 10. A step timeout fails the step; a job timeout cancels the job, and a cancelled job skips the alert step.

### Step 2: The refresh pipeline

`dat/refresh.py` runs each module's `main()` in a fixed order. When a firm's parser fails, that firm goes back to its last good rows and the others carry on:

```python
    for name in INPUTS:
        try:
            step(name, data_dir)
        except Exception as e:
            if name not in PARSERS or source_down(e):
                raise
            held[PARSERS[name]] = f'{type(e).__name__}: {e}'
            print(f'{name}: {type(e).__name__}: {e}', flush=True)
    for firm, f in reanchor_filings():
        ...
        held.setdefault(firm, f"reanchor needed: ...")
    for firm in held:
        rows.restore(firm)
    run_model(data_dir, rows, held)
```

A source that is down still stops the run, because an outage is not an unread filing. `run_model` runs `dat.balances` and `dat.engine`; if they fail, it puts back one changed firm at a time to find the one responsible. `write_behind` lists held firms in `data/behind.csv`, which the page, the memo and `check.py` read. `reanchor_filings()` asks EDGAR for each firm's 10-Q and 10-K filings and keeps those whose report period is after the anchor. Inspect the pieces offline:

```python
from dat import refresh
print(refresh.INPUTS + refresh.MODEL + refresh.OUTPUTS)
print(refresh.ANCHORS)
print(refresh.last_weeks('data'))
fs = [{'form': '10-Q', 'period': '2026-06-30'}, {'form': '10-Q', 'period': '2026-09-30'}]
print(refresh.newer(fs, '2026-06-30'))
```

```
['dat.parse_mstr', 'dat.prices', 'dat.parse_bmnr', 'dat.parse_sbet', 'dat.balances', 'dat.engine', 'dat.memo', 'dat.supply_share', 'dat.filings', 'dat.build_site']
[('MSTR', 1050446, '2026-09-30'), ('BMNR', 1829311, '2026-08-31'), ('SBET', 1981535, '2026-09-30')]
{'MSTR': '2026-12-20', 'BMNR': '2026-12-20', 'SBET': '2026-11-02'}
[{'form': '10-Q', 'period': '2026-09-30'}]
```

The order matters: `dat.prices` runs before the BitMine and SharpLink parsers because they need ETH and SBET closes, and every parser runs before `dat.balances`. `tests/test_refresh.py` pins it.

### Step 3: The merge gate

`refresh.yml` runs pytest and `check.py` with `continue-on-error`, so both results are known before it decides. It merges only when all three agree:

```yaml
      - name: squash-merge (only when pytest, check.py and CI passed), then deploy Pages
        id: merge
        if: >-
          steps.ci.outcome == 'success' && steps.tests.outcome == 'success' &&
          steps.check.outcome == 'success'
```

Two GitHub details shape the rest. A PR opened with `GITHUB_TOKEN` gets a `pull_request` CI run that waits for a person to approve it, and nobody does. So the job runs `gh workflow run ci.yml --ref "$branch"`, waits for the run whose head SHA matches its own commit, and posts a `tests` status on that commit. After the publish step, a separate best-effort step deletes the waiting run, which GitHub otherwise marks as failed with zero jobs. That is a tidy-up of the Actions list, not of main's history, and a stopgap until a GitHub App token opens the PR (decision O11). A push by `GITHUB_TOKEN` does not trigger `pages.yml` either, so the job dispatches it, waits for it, and checks that the live CSVs match the merge commit (O12). Opening and merging PRs from Actions needs the repo setting "Allow GitHub Actions to create and approve pull requests", turned on 2026-09-26.

### Step 4: One issue per failure streak

Both scheduled workflows end with the same alert pattern. It comments on an open issue with the same title if there is one, else opens a new issue. The refresh version lives in `.github/scripts/alert_issue.sh` and matches the exact title by paging through every open issue, because search matches substrings and its index lags (O13). `snapshot.yml` calls the same script:

```bash
n=$(gh api --paginate "repos/$repo/issues?state=open&per_page=100" \
      | jq -rs --arg t "$title" 'add // [] | map(select((.pull_request | not) and .title == $t)) | sort_by(.number) | .[0].number // empty')
if [ -n "$n" ]; then gh issue comment "$n" --body "Failed again: $body"
else gh issue create --title "$title" --body "Run: $body"; fi
```

The refresh uses two titles: "Weekly refresh failed" for a failed run, and "Firm held back" when a hold starts or changes.

### Step 5: Retry EDGAR 429 and 503

The first refresh run, started by hand with `workflow_dispatch` rather than by the schedule, failed on one `HTTP Error 503: Service Unavailable` from EDGAR (PR #12). `SECClient.get` in `dat/edgar.py` now retries only those two codes:

```python
    RETRY = (429, 503)  # EDGAR sheds load with these; retried with backoff, then fail loudly
    BACKOFF = (5, 15, 45)
```

```python
            except urllib.error.HTTPError as exc:
                if exc.code not in self.RETRY or wait is None:
                    raise RuntimeError(f'SEC access failed; no synthetic substitute: {url}: {exc}') from exc
                print(f'EDGAR {exc.code} on {url}; retry in {wait}s', flush=True)
                time.sleep(wait)
```

`.venv/bin/python -m pytest -v tests/test_edgar.py`:

```
tests/test_edgar.py::test_retries_503_then_succeeds PASSED               [ 33%]
tests/test_edgar.py::test_gives_up_after_backoff PASSED                  [ 66%]
tests/test_edgar.py::test_404_fails_at_once PASSED                       [100%]
============================== 3 passed in 0.03s ===============================
```

## Use It

- The `data` branch holds `kpi_snapshots.csv`, the raw JSON per day in `data/kpi/`, and `check.json`.
- Refresh PRs carry the `last week:` line, any `held back:` lines and the full `check.py` output in their body.
- The page's done-check status comes from the latest `check.json` on `data`. Since PR #17 a missing or failing check fails the Pages run, so the live page keeps its last passing build and the failed run is the signal.

## Ship It

Four workflow files and `dat/refresh.py`. Offline check: `.venv/bin/python -m pytest -q tests/test_refresh.py tests/test_edgar.py`. The live path (needs network and GitHub): run the `refresh` workflow by hand from the Actions tab.

## Decisions

```widget
decisions P6,O1,O2,O3,O4,O5,O6,O7,O8,O10
```

## What Went Wrong

- **#20:** the done check first ran before the KPI commit, so a slow EDGAR could get the whole job cancelled with no row and no alert.
- **#21:** `git show ... > data/check.json || true` left a 0-byte file. `pages.yml` now writes to `/tmp/check.json` and moves it.
- The memo's BitMine bias was hardcoded before PR #9. Run weekly, it would have failed every build from about 2026-10-13, so it is now computed from `data/staking.csv`.

## Exercises

1. Run the Step 2 snippet, then add a fake filing with `period` `'2026-05-31'` to `fs` and pass BitMine's anchor date. Predict the output before you run it.
2. Change `BACKOFF` to `(1, 2)` in a scratch copy and rerun `tests/test_edgar.py`. Say which test fails and what it counts.
3. Write down the steps `refresh.yml` runs when `dat.refresh` exits 1. Which steps are skipped, and which issue title does the alert use?
