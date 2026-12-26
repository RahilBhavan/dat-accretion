# Re-anchor runbook

When a firm files a 10-Q or 10-K for a period after its anchors, the refresh holds that firm at its last good week and
opens a "Firm held back" issue. The other firms keep updating. This page lists what to change for the next two filings.
The background is in the [capstone lesson](course/05-capstone/01-capstone/en.md).

## BitMine 10-Q for 2026-11-30

Expected in early to mid January 2027. This is an inference, not a filed date: the 5/31 10-Q's cover count is dated 7/09,
39 days after that quarter ended, and 39 days after 11/30 is January 8.

All constants are in `dat/balances.py`.

| # | constant | change |
|---|---|---|
| 1 | `BMNR_LATER` | Append `('2026-11-30', <balance sheet shares>, '2026-11-29', '10-Q balance sheet')`, then `(<cover date>, <cover shares>, <first week end on or after the cover date>, '10-Q cover')`. 11/30 is one day after the 11/29 week, like 8/31 and 8/30. |
| | | Leave the cover count out until that week's release is in `stated.csv`, then add it. The code skips it until then, but the page and memo notes would already name it. |
| 2 | `BMNR_PERIOD` | `'2026-11-30'`. Without this the hold never ends; a test fails if 1 and 2 disagree. |
| 3 | `BMNR_RSU_LATER` | Append `('2026-11-30', <unvested time-based RSUs>)`. |
| 4 | `BMNR_FILED_ETH` | Append `('2026-11-30', <ETH units, digital assets note>, '2026-11-29', '10-Q')`. `check.py` then compares it with the release. |
| 5 | `BMNR_COUNT_URL` | Add both count dates with the 10-Q's URL. The page links each count to it; a test fails if one is missing. |
| 6 | `BMNR_DILUTIVE` | Compare every option and warrant count and strike. If one changed, the list needs a start date per entry, as `SBET_DILUTIVE` has. |

Confirm in the filing, with no constant to change:

- BMNP shares outstanding at 11/30 are 3,500,000. The first BMNP buyback is booked in the week ending 2026-12-20.
- There is still no debt (D = 0).
- No BMNP was sold after June. A follow-on sale makes the preference float, and the build stops on purpose.

Rolled levels to compare the filed counts with (measured 2026-12-26):

| week ending | basic shares | note |
|---|---|---|
| 2026-11-29 | 626,691,462 | compare with the 11/30 balance sheet |
| 2026-12-13 | 616,425,462 | after the 10,266,000-share buyback |
| 2026-12-20 | 616,425,462 | roll forward to the cover date |

Two cases to expect:

- **No estimate to scale.** The weeks ending 12/06, 12/13 and 12/20 all have an estimate of 0. If that holds to the cover
  date, or a filed count is below the roll, the gap is spread evenly over the segment's weeks (decision B16). The run prints
  "spread evenly". A scale far from 1 is also worth explaining in the PR; the first three were 1.0704, 1.0014 and 0.9466.
- **A buyback in the cover week.** The build raises, because it can't tell which side of the count the buyback falls on.
  Split it by trade date from the 10-Q's repurchase table or a later release before rolling.

Rehearsed on 2026-12-26 on a scratch copy with synthetic counts, one set above the roll and one below, and once
with a cover week that had no release yet. Balances, engine, memo and the page data finished each time, and the S bias reset. That shows the code path works. It says nothing about the real counts.

## Strategy 10-K for 2026-12-31

Not dated here: no filing date has been announced in anything this project reads.

| constant | change |
|---|---|
| `Q3_PERIOD`, `Q3_10Q` | the 10-K's period and URL; rename both, since `refresh.ANCHORS` and the labels use them |
| `CLASS_A`, `CLASS_A_WEEK` | the cover count and the week that holds its date |
| `CLASS_B`, `AWARDS`, `CONVERTS` | the cover, equity note and debt note; the pinned Step 0 test imports `CONVERTS`, so copy the Q2 list into the test first |
| `PREF_ANCHOR` | keep the 6/30 anchors unless the 10-K gives unsettled STRC repurchases in shares (decision Q2). Add a 12/31 check like `Q3_STRC` |
| source label in `build()` | names the filings D, S and F come from |

## Every re-anchor

1. Branch from `main`. Copy `balances.csv`, `weekly.csv` and `attribution.csv` to scratch.
2. Change the constants, each with a comment naming its table in the filing.
3. Run `python -m dat.balances`, `python -m dat.engine`, `python -m dat.memo` and `python -m dat.build_site`. The other two
   firms' rows must be byte-identical.
4. Update the filing names in `method.md`, `methodology.md` and the memo's "Sources" note (`footnote` in `dat/memo.py`).
5. Check that the memo still prints on one page.
6. Run pytest, the `filing-verifier` agent on each new constant, then `check.py`.
7. In the PR, show old and new constants, each filed count against the roll, and the change in S and m per week.
