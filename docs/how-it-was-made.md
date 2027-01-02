# How it was made

The project went from an empty repo to a published page with a refresh workflow in two days, 2026-09-25 and 2026-09-26, in
11 pull requests after one scaffold commit. This page tells that story in order: the plan, the working method, each step and what it
found, and how the result differs from the plan. The reasons behind each choice are in
[`decisions.md`](decisions.md); the problems hit along the way are in [`build-notes.md`](build-notes.md).

## The plan

Before any code, a written spec set out the question, the math, the data sources, the architecture, a
build plan of seven steps (0 to 6), and one acceptance check per step. The spec's hypothesis was that both
opposite rotations add net coins per share, because Strategy and BitMine sit on opposite sides of the line
m = q. The spec also said what happens if they don't: the map still states the exact break-even price as a
fact.

The spec lives outside this repo because it also holds material that is not about the engineering. Its
engineering half is mirrored here, in `CLAUDE.md` and `.claude/rules/`.

The shape was copied from an earlier project of the author's, Spine: Python 3.12, the standard library plus
numpy, one `python -m` module per step, a static site, and GitHub Actions committing data to a separate
branch. No database and no framework.

## The working method

The build used Claude Code, with the plan and the decisions kept by the person directing it and the work
split among three kinds of agent:

| role | does | never |
|---|---|---|
| orchestrator | reads the spec and rules, asks the user when a choice changes the output, dispatches the others, writes the PR | writes the step's code |
| `runner` | implements one step against a named acceptance check | decides open questions |
| `reviewer` | adversarially checks a finished change: reruns tests, recomputes numbers by hand, looks for silent failures | edits |
| `filing-verifier` (`.claude/agents/`) | opens each filing at a row's `filing_url` and confirms the row's numbers appear in it | edits |

The `build-step` skill (`.claude/skills/build-step/SKILL.md`) fixes the loop for every step:

1. Read the step's row in the build plan, its spec section, and `.claude/rules/*`. Ask the user about any
   open decision that changes the output.
2. Branch from `main` with the step's branch name.
3. Dispatch `runner` with the exact files, the acceptance check as a command, a style anchor, and the hard
   constraints (stdlib plus numpy, parse by label, fail loudly, every row keeps `filing_url`).
4. Dispatch `reviewer`, and for the parsing steps `filing-verifier`, in parallel. Send must-fix items back to the same runner.
   Repeat until clean.
5. Commit, push, open a PR whose body pastes the acceptance check's real output, and wait for CI.
6. Merge by squash only when the user says so.

`main` is protected: after the scaffold commit, every change landed through a squash-merged PR with the
`tests` check green.

Three rule files keep decisions from drifting between steps. `method.md` is the math source of truth,
`data.md` covers sources and provenance, and `framing.md` covers page language. When a step settled a
question, the decision went into the rule file with its date, in the same PR.

## Step by step

| step | PR | merged | work | tests after |
|---|---|---|---|---|
| scaffold | (direct) | 09-25 | layout, rule files, `build-step` skill, `filing-verifier` agent | 0 |
| 0a | #1 | 09-25 | daily KPI snapshot and CI | 5 |
| 0b | #2 | 09-25 | Strategy's net definition rebuilt from filings; BMNP terms | 11 |
| 1 | #3 | 09-25 | Strategy 8-Ks parsed into `actions.csv`, `stated.csv` | 19 |
| 2 | #4 | 09-25 | Strategy balances, daily prices, weekly m and q | 29 |
| 3 | #5 | 09-25 | BitMine actions, balances, weekly m and q | 72 |
| 4 | #6 | 09-25 | attribution engine with exact recompute | 88 |
| 5 | #7 | 09-25 | public page and Pages deploy | 96 |
| 6 | #8 | 09-26 | `check.py`, memo, methodology, workflow hardening | 107 |
| refresh | #9 | 09-26 | weekly job that rebuilds everything from new filings | 114 |
| 7 | #10 | 09-26 | SharpLink as a third firm | 134 |
| retry | #12 | 09-26 | EDGAR 429 and 503 retry with backoff | 137 |

### Step 0a: start the clock on the KPI snapshot (#1)

Strategy's KPI API returns only the current value. Every day without a saved snapshot is lost for good, so
this went first, before any analysis. `dat/snapshot_kpi.py` fetches the API plus the MSTR close, checks
every field is a finite positive number, appends a row, and saves the raw JSON for the day.
`snapshot.yml` runs it daily and appends to the `data` branch without ever force-pushing.

### Step 0b: rebuild Strategy's metric from filings (#2)

The gate: rebuild net sats per share from the latest 8-K and the Q2 10-Q within 0.5% of the API, or fall
back to anchoring levels on the API. Reading the glossary in Strategy's 2026-08-24 FWP showed the spec's
definition differed in three ways (in-the-money converts, fully diluted shares, USD Cash). The engine
adopted Strategy's version, as the spec required. The rebuild landed at +0.107% on net sats per share and
−0.114% on mNAV, so the gate passed and levels are computed, not borrowed. The test pins those numbers
against one saved snapshot. BMNP's terms came from its Certificate of Designations.

### Step 1: parse Strategy's 8-Ks (#3)

`dat/edgar.py` became the one SEC client: identifying User-Agent, 0.6 s throttle (0.2 s since decision O17), disk cache. The parser
reads each 8-K's ATM, bitcoin, repurchase and reserve sections by label. Acceptance: each week's rolled BTC
equals the 8-K's stated holdings exactly. It did, except for two weeks where Strategy's own filings
disagree with each other by 1 BTC. Both are listed with their arithmetic; any other miss fails. The
reviewer's first pass found a path where a trade could be skipped silently. It was closed before merge.

### Step 2: balances and prices (#4)

The spec's check (rolled USD Reserve equals every 8-K) could not pass: the filings round the reserve to
the nearest $1M, $10M or $100M and, before August, don't itemize flows into it. With the user, the rule changed to:
take R as stated, and use the roll as a check within each filing's rounding from 2026-08-02. Eight checked
weeks pass. Prices then came from Yahoo and CoinGecko. Free sources replaced both on 2027-01-02.

### Step 3: BitMine (#5)

BitMine's weekly releases are prose, not tables, and never state a share count. Three decisions came out of
this step: what counts as C, R and F for BitMine; no separate staking rows (the data showed "ETH acquired"
already includes staking); and how to estimate S between filings. The reviewer ran three rounds, each
finding a new phrasing the parsers' word lists missed. Rounds 2 and 3 replaced the lists with structural
rules: every dollar amount in a reserve sentence must be consumed, every "USD Reserve" mention must sit in
a known pattern, hedged flows raise, and a holdings change with no parsed purchase raises. BitMine's
rolled ETH matched strategicethreserve.xyz at −0.0006%.

### Step 4: the engine (#6)

`dat/engine.py` splits each week's change in n into price, convert flips, each action, carry, and a
residual, recomputing n exactly after each part. The residual caught an error in the rules: `method.md`
said the $1.59 billion of USD Cash first reported for 2026-08-23 already existed. The residual was
$1,570.1 million, exactly the 8-K's "remaining net proceeds from MSTR Stock sales". The cash was new and was
already counted. The rule was corrected from the filing, and the week's residual fell from 37.9% to 0.5%.
The reviewer rebuilt four weeks from raw balances in an independent script; every row matched to 7 or more
digits.

### Step 5: the page (#7)

Plain HTML, CSS and JavaScript with hand-drawn SVG and no external scripts. The map shares one axis range
for q and m so the line m = q is a true diagonal. Every line of copy was checked against `framing.md`.
Acceptance was measured in headless Chromium: at 375 px, the page width equals the viewport and all 33 dots
link to filings. Screenshots at 375 and 1280 px led to three fixes.

### Step 6: done check, memo, methodology (#8)

`check.py` compares the rebuild against live sources and exits 0 only if every check passes: 12 of 12 at
merge. The first review failed the workflow: `check.py` ran before the KPI row was committed, so a slow
EDGAR could time out the job, and GitHub cancels rather than fails a timed-out job, skipping both the commit
and the alert. The KPI row now commits first. The data showed the spec's hypothesis did not hold for
BitMine, so the memo states the counts: Strategy on its adding side in 18 of 18 weeks, BitMine in 0 of 15.
Because BitMine's closest week is near the size of a known bias in its share estimate, `dat/memo.py` fails
the build if removing that bias would move any week across the line.

### After v1: weekly refresh, SharpLink, retry (#9, #10, #12)

- **Refresh (#9)**: without it the page would freeze at the last hand-run week. `refresh.yml` runs the
  pipeline every Tuesday (on weekdays since 2026-12-23), opens a PR with the check output, and merges it only when everything passes. It
  stops for a person when a new 10-Q or 10-K means the anchors need updating. As of 2026-10-21, none of the four
  scheduled runs (9/29, 10/06, 10/13, 10/20) has merged a refresh; refreshes landed through runs started by hand
  (9/26, 10/08, 10/14) and through ordinary PRs.
- **SharpLink (#10)**: the spec's planned v1.1. SharpLink files irregularly, so, by the user's choice, it
  has rows only on the four dates its filings state ETH holdings. MSTR and BMNR rows came out byte-identical.
- **Retry (#12)**: the first refresh run, started by hand, failed on one HTTP 503 from EDGAR. The client now retries
  429 and 503 three times with backoff, then fails loudly as before.

### After v1, part 2: Pages gate, figures-first page, guards, redesign and social cards (#15, #17, #18, #19, #20)

- **Pages gate (#17)**: the Pages job copied `data/check.json` from the `data` branch with `|| true`, so a
  missing or failing check still deployed and the page showed the failure. The step now fails unless the
  check's status is `pass`, so the live page keeps its last passing build. The page stops updating
  instead of showing a failure, and the failing Pages run is the signal.
- **Figures-first page (#18)**: at that stage the h1 became the memo's title, built by the same code. Each firm gets a
  card with its preferred close against break-even, and each bar panel shows totals since the anchor week.
  The slogan hero and buttons are gone, and the method section folds. At 375 px there is no horizontal
  scroll, and each of the 37 map marks links to an sec.gov filing.
- **Guards (#15)**: `states()` in `dat/engine.py` built any firm it did not name as SharpLink. It now
  raises on an unknown firm. `build_bmnr()` raises when actions hold more than one BMNP `issue_pref` row:
  after a follow-on sale the liquidation preference floats, so q = close/100 stops holding. The build
  stops instead of relying on a weekly recheck by hand. Rebuilt `balances.csv`, `weekly.csv` and
  `attribution.csv` came out identical.
- **Site redesign (#20)**: a "By week" chart shows each week's preferred close against its break-even
  ($100 × m) for STRC and BMNP, and SharpLink's m against 1. Firm cards became bullet tracks with the close, a break-even tick and the
  gap. Attribution bars use five colours, with a tick for each week's net change and a totals
  strip per firm. The map gained a touch pin and 24 px hit targets. Only `site/` changed. At 375 px, in
  light and dark, there is no horizontal scroll, and all 37 map marks link to an sec.gov filing.
- **Social cards (#19)**: `python -m dat.social` turns the page's `build()` output into 1200x675 SVG
  cards, map replay frames, draft posts and a list of every filed action with its link, in the gitignored
  `private/social/<week_end>/`. It uses only the standard library. A script outside the package renders
  PNG, MP4 and GIF with Playwright, Chromium and ffmpeg, and posting stays manual. A test scans every
  generated string for em dashes and banned words.

## October 8 follow-up

PR #21 brought Strategy and BitMine through October 4 and documented the September 27 1-BTC
rebase: later filings balance from the stated holdings, unlike the two earlier gaps. PR #24 dated
split filing periods to their own ends and rolled USD assets through holdings-only quarter-end rows.

PRs #22 and #25–28 revised how the findings are presented: equal-size map marks with paths,
hatched residuals, a one-page memo led by a break-even table, grouped caveats, and a plain page
heading with figures and gauges beside it. The page and memo share figures but now have different
titles. A four-step trade example and three term cards explain the mechanism before the analyst
sections; a build strip identifies the author and gives counts from the current data.

The earlier agent reader tests cover intermediate layouts. Three fresh AI readers tested the final redesign, all identifying both conditions and scoring it
4/5. Their repeated common-versus-preferred headline confusion prompted a narrower heading.
The same readers confirmed that the revised heading resolves that confusion.
`docs/reader-test.md` records both rounds and a reusable human-test protocol.

## Graphics redesign, 2026-10-13

Outside feedback on the page asked for four changes: lead with the economic intuition before the formulas, make
the mechanism visual with a before/after balance sheet, cut colors and labels, and use consistent scales. The
redesign follows Tufte's *The Visual Display of Quantitative Information*. A toy balance sheet and a small
rotation table now come before the formulas, because the filed trade adds about 0.01% of Strategy's net coin
value and can't be seen at true scale. The by-week chart and the attribution bars each moved to one scale shared
by the three firms (percent of break-even; basis points of n). Firm colors stay only on the map, where firms share
an axis. The gauges became a table with sparklines, since the hero holds nine numbers. Decision M24 records it.
The social cards lost their filled bands and firm colors the same way. The same pass covered the course: `python -m
dat.figures` draws the figures that GitHub showed only as `widget` text: net coins built from C, R, D and F, three
weeks split into parts in basis points, and the toy balance sheet, each in light and dark. Diagrams that drew
quantities as boxes and arrows became figures or tables (the residual test, the twelve slips); the trace-one-row
flowchart now carries the 7/26 row's numbers. Process flowcharts stayed as they were. The new design hasn't been
reader-tested yet.

## Plan against result

| spec said | result | why |
|---|---|---|
| Strategy and BitMine only; SharpLink in v1.1 | three firms | SharpLink added the same day as v1, on filed dates only |
| spec's definition of N and S | Strategy's own glossary definition | the spec's rule: Step 0 adopts Strategy's definition if it differs |
| rolled USD Reserve equals every 8-K | R as stated; roll checked within rounding from 8/02 | filings round R and don't itemize early flows |
| BitMine staking as carry rows | no staking rows | "ETH acquired" already includes staking |
| BitMine ETH within 0.1% of the site on the latest date | compared at the site's snapshot date | the site lags about four weeks |
| residual under 5% every week | under 5% or within R rounding, Strategy from 8/02 | a quiet week with rounded filings fails with nothing wrong |
| one chart library from jsDelivr | no external scripts | hand-drawn SVG was enough |
| hypothesis: both rotations add | Strategy 18 of 18 weeks, BitMine 0 of 15 | stated as counts, with the bias sensitivity |
| hand-run build | weekly refresh workflow; scheduled runs have not yet merged a refresh unattended | added after v1 |

## Verified

- At v1, a fresh clone with an empty filing cache rebuilds all four derived CSVs byte-identical to the committed
  ones.
- After SharpLink, 137 offline tests pass and `python check.py` passes 16 of 16 against live data.
- `filing-verifier` matched every row of `actions.csv` and `stated.csv` to its filing.

- On 2026-10-08, 152 offline tests pass and the live done check passes 18 of 18 checks against the
  October 4 data (44 of 44 filing URLs return HTTP 200). No newer anchor-period 10-Q or 10-K was
  returned by the reanchor scan.
