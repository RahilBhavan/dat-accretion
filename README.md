# DAT Research · A student project on crypto treasuries

Can a company hold more bitcoin while each diluted share represents less? This educational project follows Strategy, BitMine and SharpLink from SEC filings to weekly balances. Use the same records to test how issuing shares changes the answer. The scenarios illustrate accounting mechanics and provide no investment advice.

## Try the student lab

The dashboard lab starts with synthetic examples. Try **Synthetic issuer 2** and compare the two growth lines. For a local exercise with the weekly records, run `python3.12 -m terminal.student --weekly student.html` from the project root and open the new file in a browser. The lab runs offline without an account or a private archive. Choose a new filename for each build. Keep the weekly file local. Omit `--weekly` to build the synthetic edition.

1. Choose BitMine. Compare **Holdings** with **Units per share**. In **Observation history**, check how the diluted share count changed between two dates.
2. Compare the closing date in the source column with the observation date. Find the underlying rows in [balances](data/balances.csv) and [weekly prices](data/weekly.csv). Some share counts are estimates.
3. Change the hypothetical issue price while holding the raise and fee fixed. Find where the effect on net asset value per share changes sign. The chart tracks gross tokens per share. Net asset value also accounts for cash, debt and preferred claims.

**Reset example** switches to synthetic data. **Weekly data** restores the public records. Imported files stay in the tab. Exports can contain your own data.

## Research dashboard

[![ci](https://github.com/RahilBhavan/dat-accretion/actions/workflows/ci.yml/badge.svg)](https://github.com/RahilBhavan/dat-accretion/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-142e28)](LICENSE)

**Live:** <a href="https://treasury.rahilbhavan.com">treasury.rahilbhavan.com</a> · <a href="https://rahilbhavan.github.io/dat-accretion/">filing dashboard</a>

<a href="https://treasury.rahilbhavan.com"><img src="docs/hero.png" alt="Preferred price against each firm's market multiple. Synthetic costs open a band where neither trade gains. BitMine's $96.00 December close falls $0.22 short of its $96.22 line after fees and a year of dividends. Strategy's December close and both June closes stay outside the band."></a>

At the 18 December 2026 close, Strategy could issue common stock to retire its STRC preferred, and BitMine could issue its BMNP preferred to retire common stock. Both would increase net coins per diluted share before costs. This project measures every capital action by Strategy (BTC), BitMine (ETH) and SharpLink (ETH) since 2026-06-01 with one definition, and links each row to its SEC filing. The model holds asset prices fixed and does not measure shareholder returns.

[Stock moves and hedges](site/trader.html) compares ten treasury stocks with the coin price at each US session close. Run `python -m dat.trader` to refresh the [matched prices](site/trader-prices.json). See [methods and tests](site-src/trader/README.md).

| Read it in | Start here |
|---|---|
| 30 seconds | [Research note](https://treasury.rahilbhavan.com) |
| 3 minutes | [One-page PDF memo](https://www.rahilbhavan.com/research/treasury/memo.pdf) |
| 30 minutes | [Full study](https://www.rahilbhavan.com/research/treasury/study/index.html) and its [six source rows](site/rotation.csv) |

[26-week financing study](docs/financing-study.md) · [Synthetic demo](https://dat.rahilbhavan.com/demo.html) · [Discuss an institutional evaluation](mailto:rahil@bhavanzim.com?subject=DAT%20Research%20pilot)

For the January 2027 financing study, see the [frozen protocol](docs/research-protocol.md) and [private collection runbook](docs/study-operations.md).

## Results

Closes are from 18 December 2026 and holdings from 20 December. Prices are USD per preferred share.

| Hypothetical trade | Close | Break-even before costs | After synthetic fees | Fees and one year of dividends |
|---|---:|---:|---:|---:|
| Strategy: issue common, retire STRC | $95.08 | $104.17 (gains below) | $102.11 | not modeled |
| BitMine: issue BMNP, retire common | $96.00 | $86.12 (gains above) | $87.87 | $96.22, short by $0.22 |

The costs are synthetic: a 1% issuance fee and 0.5% slippage per leg. The carry case adds BMNP's $9.50 annual dividend. The gain disappears on day 356. These are tests, not records of trades: in the week to 20 December, BitMine bought BMNP back. Inputs are in [`site/rotation.csv`](site/rotation.csv) and the formula is in [`site/rotation.js`](site/rotation.js). This example is fixed at revision `75543090` and does not refresh.

## Fundamentals

[The comparison page](site/fundamentals.html) adds financial statements for the ten capital-map issuers. It keeps two timelines separate. The treasury model uses the disclosed dates for MSTR, BMNR and SBET. The SEC panel uses dated annual and year-to-date filings, including missing fields. [Model definitions](site-src/playbook/MODELS.md) cover the price breakdown, funding scenarios, cash flows and stock risk.

Run `python -m dat.fundamentals` to rebuild [the statement snapshot](site/fundamentals.json) from SEC Company Facts and submissions. This step also reads the independently maintained capital-map closes and 13F totals. The weekday refresh runs it after the weekly build. `python -m dat.playbook` rebuilds the weekly inputs offline. Serve the site over HTTP so the browser can fetch both JSON files.

Other outputs are rebuilt from the filings, so their figures are not typed here:

- **Weekly break-even.** [`docs/memo.md`](docs/memo.md) has each firm's market multiple (net mNAV), break-even price and last close.
- **Actions.** [`data/actions.csv`](data/actions.csv) has one row per share sale, buyback, preferred trade, coin purchase or sale, and carry item, each with its `filing_url`.
- **Coverage.** Strategy and BitMine are measured on weekly filing dates. SharpLink is measured only on dates its filings state ETH holdings, so compare firms only on common dates. [`data/behind.csv`](data/behind.csv) lists any firm held at an earlier week.
- **Playbook.** [`playbook.html`](https://rahilbhavan.github.io/dat-accretion/playbook.html) tests hypothetical trades, weekly rules and coin price falls on the filed balances.

## How it works

1. `dat/parse_mstr.py`, `dat/parse_bmnr.py` and `dat/parse_sbet.py` read filing tables by row label. An unknown label raises an error.
2. `dat/prices.py` and `dat/balances.py` join daily closes to holdings and diluted shares.
3. `dat/engine.py` splits each week's change in net coins per share into price, each action, carry and a residual. Break-even is the preferred claim × the market multiple.
4. `dat/memo.py`, `dat/build_site.py` and `dat/capital.py` write the memo, dashboard and [capital map](https://rahilbhavan.github.io/dat-accretion/capital/).

`dat/refresh.py` runs the weekly rebuild. `check.py` compares it with Strategy's API, tests the residuals and fetches every filing URL.

## Run it

Prerequisites: Python 3.12 or later, [uv](https://docs.astral.sh/uv/) and Node 24. The tests need no network and no credentials.

```bash
uv venv && uv pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q
node site-src/playbook/rotation.test.cjs   # the case above, both sides of each line
```

Rebuild the memo and page data from the committed CSVs, offline:

```bash
.venv/bin/python -m dat.memo
.venv/bin/python -m dat.build_site
```

These two need the network. `check.py` exits 0 only if every check passes.

```bash
.venv/bin/python check.py
.venv/bin/python -m dat.refresh
```

[`docs/overview.md`](docs/overview.md) covers the scheduled workflows.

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
- [`docs/course/`](docs/course/README.md): a 24-lesson course that teaches the project from scratch, with quizzes.
- [`docs/release-evidence.md`](docs/release-evidence.md): how a release is checked before it is published.
- [`docs/research-protocol.md`](docs/research-protocol.md): a proposed test on 2027 filings. No observations collected yet.
- [`docs/updates-and-history.md`](docs/updates-and-history.md): repricing between filings, and Strategy's history since 2020.
- [`docs/README.md`](docs/README.md): index of every file in `docs/`.

## Sources

- SEC EDGAR: Strategy 8-Ks and Q2 and Q3 10-Qs (CIK 1050446), BitMine 8-K releases, 10-Q and FY-end 10-K (CIK 1829311), SharpLink 8-Ks and Q2 and Q3 10-Qs (CIK 1981535). Filings dated from 2026-06-01. Requests send an identifying User-Agent and stay under EDGAR's rate limit.
- Strategy's KPI API (`api.strategy.com/btc/bitcoinKpis`): current value only, saved daily to the `data` branch.
- Yahoo Finance daily closes for MSTR, STRC, STRK, STRF, STRD, BMNR, BMNP and SBET, from 2026-05-25. CoinGecko BTC and ETH daily closes.
- strategicethreserve.xyz was the outside check on ETH holdings until it stopped listing them (its page, 2026-10-25). BitMine's weekly ETH is now checked only against its own 10-Q and 10-K.

Every number traces to a filing through `filing_url`. The CSVs in `data/` are committed. Raw filings are cached in `data/raw/` (gitignored) and can be fetched again from EDGAR.

## Scope and limits

- Independent research. Not affiliated with Strategy, BitMine or SharpLink.
- The project states per-share effects and break-even prices. It makes no judgment on any decision and gives no forecast or investment view.
- The model holds asset prices fixed and assumes a $100 preferred claim. It measures neither shareholder returns nor the volume available at the quoted prices. No order book was measured.
- Figures outside the fixed December example change when a new refresh merges.
- Some values are labeled estimates. BitMine's share count S is estimated between filings and carries an upward bias, whose current size the memo states. BitMine `buy_coin` dollar values are coins × the week's ETH close.
- BitMine's releases do not separate staking rewards from purchases. SharpLink's staking is inferred from its holdings changes.
- Residuals are tested only for Strategy from 2026-08-02. Before that date, and for BitMine and SharpLink, they are reported and not tested.

## License

[MIT](LICENSE) for this project's code and analysis. Third-party filings and price data belong to their owners. `site-src/anatomy-kit/` carries its own MIT license.

Part of [Rahil Bhavan's projects](https://github.com/RahilBhavan).
