# dat-accretion: Strategy, BitMine and SharpLink capital actions measured in net coins per share

[![ci](https://github.com/RahilBhavan/dat-accretion/actions/workflows/ci.yml/badge.svg)](https://github.com/RahilBhavan/dat-accretion/actions/workflows/ci.yml)

**Live:** https://rahilbhavan.github.io/dat-accretion/

<img src="docs/map.svg" width="240" alt="Break-even map of net mNAV m against preferred price q, one mark per firm-week since the end of May 2026. Strategy's rotation adds above the m = q line and BitMine's below it. SharpLink, which has no preferred, sits at q = 1. The memo counts the weeks on each side.">

This project measures every capital action by Strategy (BTC), BitMine (ETH) and SharpLink (ETH) since 2026-06-01 on one ruler: Strategy's own net coins per share definition, applied to all three firms. Python parsers read SEC 8-K and 10-Q filings into a ledger where each row links to its filing. A standard-library engine gives each action's per-share effect at disclosed prices and the price at which that effect changes sign. The output is a static page, a one-page memo, and the CSVs behind them.

## Results

The current figures are not typed here, so they cannot go stale. Each refresh rebuilds them from the filings:

- **Break-even.** [`docs/memo.md`](docs/memo.md) opens with each firm's net mNAV, the preferred stock's break-even price and its last close for the latest filed week. It also counts the weeks each preferred closed below its break-even.
- **Actions.** [`data/actions.csv`](data/actions.csv) has one row per share sale, buyback, preferred trade, coin purchase or sale, and carry item, each with its sec.gov `filing_url`.
- **Coverage.** Strategy and BitMine are measured on the dates in their weekly filings. SharpLink is measured only on the dates its filings state ETH holdings, and nothing is carried forward between them. [`data/behind.csv`](data/behind.csv) lists any firm held at an earlier week because a later filing is not yet included.
- **Playbook.** [`playbook.html`](https://rahilbhavan.github.io/dat-accretion/playbook.html) tries hypothetical trades, weekly rules, coin price falls and deal terms on the filed balances.
- **Checks.** The offline pytest suite runs on every PR and push to `main` (the `ci` badge above). The live done check, `check.py`, compares the rebuild with Strategy's API, tests the weekly residuals and fetches every filing URL. The page shows its latest result.

## How it works

1. `dat/snapshot_kpi.py` saves Strategy's KPI API values each day, because the API keeps no history.
2. `dat/parse_mstr.py`, `dat/parse_bmnr.py` and `dat/parse_sbet.py` read 8-K tables by row label (an unknown label raises) and write `data/actions.csv` and `data/stated.csv`. `dat/edgar.py` fetches filings and caches them in `data/raw/`.
3. `dat/prices.py` writes Yahoo and CoinGecko daily closes to `data/prices.csv`. `dat/balances.py` rolls 10-Q anchors forward into `data/balances.csv` and `data/weekly.csv`.
4. `dat/engine.py` splits each week's change in net coins per share into price, in-the-money flips, each action, carry and a residual (`data/attribution.csv`). The break-even price is the liquidation preference × net mNAV.
5. `dat/memo.py` writes the memo and map. `dat/supply_share.py` writes BitMine's share of ETH supply to `data/bmnr_supply_share.csv` and `docs/bmnr-supply-share.md`. `dat/filings.py` writes restyled copies of the cited filings. `dat/build_site.py` writes the page data for `site/`, and `dat/playbook.py` the filed inputs for the Playbook page.

6. `dat/backers.py`, `dat/f13.py` and `dat/deals.py` write `data/capital/`: investors named in resale prospectuses, 13D, 13G and 13F holdings, and deal terms with their quotes. `dat/capital.py` turns them into the [capital map](https://rahilbhavan.github.io/dat-accretion/capital/). These run by hand, once a quarter.

`dat/refresh.py` runs steps 2 to 5 in order. `check.py` runs the live checks.

## Run it

Prerequisites: Python 3.12 or later, [uv](https://docs.astral.sh/uv/), and Node 24 only to rebuild the balance figure. The tests need no network and no credentials.

```bash
uv venv && uv pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q
```

`requirements-dev.txt` pins every dependency CI installs on Linux, direct and transitive. It is compiled from `pyproject.toml`; to change a dependency, edit `pyproject.toml` and run `uv pip compile pyproject.toml --extra dev --python-version 3.12 -o requirements-dev.txt`. A test fails if the file and `pyproject.toml` disagree.

Rebuild the memo and the page data from the committed CSVs (offline):

```bash
.venv/bin/python -m dat.memo         # docs/memo.md, docs/memo.html, docs/map.svg
.venv/bin/python -m dat.build_site   # site/data.json and site/playbook.json
node site-src/playbook/model.test.mjs # the Playbook's arithmetic against the filed weeks
node site-src/balance/build.mjs      # site/balance.js
```

Share card (only after changing `site-src/og/og.html`):

```bash
chromium --headless --hide-scrollbars --allow-file-access-from-files --window-size=1200,630 --screenshot=site/og.png site-src/og/og.html
```

These commands need the network:

```bash
.venv/bin/python check.py            # live done check; writes data/check.json, exits 0 only if every check passes
.venv/bin/python -m dat.snapshot_kpi # appends today's Strategy KPI row to data/kpi_snapshots.csv
.venv/bin/python -m dat.refresh      # parses new filings and rebuilds the CSVs, memo and site
```

The memo PDF is printed from `docs/memo.html` with headless Chrome. `.github/workflows/refresh.yml` has the exact command.

GitHub Actions runs four workflows. `ci` runs pytest on each PR and push to `main`. `snapshot` saves the KPI row to the `data` branch each day and runs `check.py`. `pages` deploys the site only when the latest done check passed. `refresh` runs on weekdays, opens a PR when a filing changed the rows, and squash-merges it only when pytest, `check.py` and CI pass. A firm whose new filing can't be read is held at its last good week, listed in `data/behind.csv` and labeled on the page, while the others update.

## Repository layout

- `dat/`: one module per pipeline step, run as `python -m dat.<module>`.
- `data/`: the committed CSVs (actions, stated, balances, weekly, prices, attribution, staking).
- `docs/`: memo, methodology, decisions, build notes and a course.
- `site/`: the static page, self-hosted fonts and restyled filing copies.
- `site-src/`: Node source for the balance figure, the Playbook's model test, and the share card's HTML.
- `tests/`: pytest suite, offline.
- `check.py`: the live done check.
- `.claude/rules/`: the method, data and framing rules the code follows.
- `.github/workflows/`: `ci`, `snapshot`, `pages` and `refresh`.
- `data` branch: daily Strategy KPI snapshots and `check.json`, appended by the `snapshot` workflow.

## Documentation

- [`docs/overview.md`](docs/overview.md): what the project does and how the pieces fit. Start here.
- [`docs/capital-map.md`](docs/capital-map.md): who funds ten treasury companies, on what terms, and how that is checked.
- [`docs/methodology.md`](docs/methodology.md): definitions, formulas and labeled estimates.
- [`docs/memo.md`](docs/memo.md): the one-page memo with the break-even table ([PDF](docs/memo.pdf)).
- [`docs/findings.md`](docs/findings.md): what the filings show from 2026-05-31 to 2026-12-20 (dated snapshot).
- [`docs/decisions.md`](docs/decisions.md): every decision, why, and the alternative it rules out.
- [`docs/how-it-was-made.md`](docs/how-it-was-made.md): the build, step by step.
- [`docs/build-notes.md`](docs/build-notes.md): problems hit while building and what they did to the numbers.
- [`docs/reader-test.md`](docs/reader-test.md): earlier reader results and the human-test protocol.
- [`docs/course/`](docs/course/README.md): a 24-lesson course that teaches the project from scratch, with quizzes.
- [`docs/README.md`](docs/README.md): index of every file in `docs/`.

## Sources

- SEC EDGAR: Strategy 8-Ks and Q2 and Q3 10-Qs (CIK 1050446), BitMine 8-K releases, 10-Q and FY-end 10-K (CIK 1829311), SharpLink 8-Ks and Q2 and Q3 10-Qs (CIK 1981535). Filings dated from 2026-06-01. Requests send an identifying User-Agent and stay under EDGAR's rate limit.
- Strategy's KPI API (`api.strategy.com/btc/bitcoinKpis`): current value only, saved daily to the `data` branch.
- Yahoo Finance daily closes for MSTR, STRC, STRK, STRF, STRD, BMNR, BMNP and SBET, from 2026-05-25. CoinGecko BTC and ETH daily closes.
- strategicethreserve.xyz: was the independent check of BitMine's and SharpLink's ETH holdings. Its page said on 2026-10-25 that it is winding down and no longer lists holdings, so `check.py` prints the check as SKIP and leaves it out of the pass count; it was the last outside source. `check.py` also compares BitMine's weekly ETH with the units its 10-Q (5/31) and 10-K (8/31) state, within 0.1%. Those are BitMine's own filings, and nothing checks the weeks after them until the next one.

Every number traces to a filing through `filing_url`. The CSVs in `data/` are committed. Raw filings are cached in `data/raw/` (gitignored) and can be fetched again from EDGAR.

## Scope and limits

- Independent research. Not affiliated with Strategy, BitMine or SharpLink.
- The project states per-share effects and break-even prices. It makes no judgment on any decision and gives no forecast or investment view.
- Figures change when a new refresh merges.
- Some values are labeled estimates. BitMine's share count S is estimated between filings and carries an upward bias, whose current size the memo states. BitMine `buy_coin` dollar values are coins × the week's ETH close.
- BitMine's releases do not separate staking rewards from purchases. SharpLink's staking is inferred from its holdings changes.
- Residuals are tested only for Strategy from 2026-08-02. Before that date, and for BitMine and SharpLink, they are reported and not tested.

## License

[MIT](LICENSE) for this project's code and analysis. Third-party filings and price data belong to their owners. `site-src/anatomy-kit/` carries its own MIT license.

Part of [Rahil Bhavan's projects](https://github.com/RahilBhavan).

## Between filings

The daily Pages build runs `DAT_DAILY_CLOSES=1 python -m dat.build_site` after the existing check passes. For Strategy and BitMine it matches the common, preferred and coin closes by date, then runs the last balance through the engine at those prices. Exchange and UTC closes have different cutoffs. Dilution follows the common close. Holdings and financing stay fixed. A held firm gets no new comparison. SharpLink has no preferred. The dated inputs are in `daily` in the deployed page’s data.json. If a feed fails, the build warns and uses committed closes for that firm. The filing history and memo stay unchanged.

The trade list converts the engine’s `dn_per_dollar` to dollars of value to common holders per $100 transacted using the period’s diluted share count and closing coin price. This measures a change in net asset backing, not a cash distribution or a market return.

## Strategy since 2020

The history page (`site/history.html`) is generated locally and on Pages by `python -m dat.history_site`. Open it after the build. It joins the earlier disclosures to the weekly rows from May 31, 2026. Each year groups disclosures by filing date and quarter balances by period end.

- [Filing index](data/history_sources.csv) covers Strategy’s 8-Ks from July 2020 through May 2026 and the 10-Qs and 10-Ks from the June 2020 baseline through September 2026. The source IDs are stable parser keys. Append future quarterly reports with new IDs.
- [Quarterly balances](data/history_quarters.csv) use BTC units and cash and equivalents on the balance sheet. [Cash flows](data/history_cash.csv) cover financing and digital asset purchases and sales in signed USD. Use these for totals. The reader checks financing against the filed subtotal before subtracting prior year-to-date amounts. It combines convertible debt and equity classifications and groups the 2026 other financing outflows with secured principal payments because the line labels change.
- [Disclosure detail](data/history_events.csv) includes BTC purchases and sales, ATM sales, preferred offerings, borrowings, conversions and redemptions. Windows can overlap. The September 2021 cumulative BTC report includes August. The change column removes that overlap. Four differences larger than one BTC have a gap period and a quarterly source. The quarterly statements cover those purchases in aggregate. Individual trade dates and amounts remain incomplete. No pre-June 2026 per-share attribution is inferred from quarter-end cash.

Run `python -m dat.history` to rebuild the early CSVs from the indexed SEC documents. Raw documents are cached. Then run `python -m dat.history_site`. New weekly rows appear on the next site build. New quarterly formats require review of the statement labels and comparative periods.
