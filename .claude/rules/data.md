# Data: sources, access, provenance

## Sources

| source | use | notes |
|---|---|---|
| Strategy 8-Ks, CIK 1050446 | ATM sales by ticker, STRC repurchases, BTC trades, USD Reserve/Cash | weekly, Mondays |
| Strategy Q2 10-Q | shares, each preferred's notional, converts, debt | anchor; reanchor on Q3 10-Q |
| `https://api.strategy.com/btc/bitcoinKpis` | netSatsPerShare, netBtcReserve, amplification, mNav | current value only, no history |
| BitMine 8-K ex99-1, CIK 1829311 | ETH held, buybacks, BMNP and direct offerings, staking | weekly |
| BitMine May 31 10-Q | shares, balance sheet anchor | |
| BitMine 9.50% preferred release + 424B | BMNP liquidation preference, dividend | verify in Step 0 |
| SharpLink 8-Ks + ex99-1, CIK 1981535 | ETH held (stated dates only), offerings, buybacks, ETH purchases | irregular; last 8-K 2026-08-10 |
| SharpLink Q2 10-Q | shares, cash, warrants, awards, net proceeds, treasury cost | anchor; reanchor on Q3 10-Q |
| SEC fails-to-deliver files (https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data) | closing prices of all 15 listed securities since 2025-04-01 (`dat/closes.py`) | "closing price on previous day"; public, free to redistribute; two to four weeks late; no row on a day without an open fail |
| IEX HIST TOPS files | last trade on IEX for recent days (`dat/iex.py`, `prices.yml`) | not the official close; only trades within 2 minutes of the close count; credit line required; kept about five days |
| Uniswap v3 pools | BTC, ETH at 00:00 UTC for the weekly engine (`dat/prices.py`) | replaced CoinGecko 2027-01-02 |
| Uniswap v3 pools on Ethereum (`dat/onchain.py`) | BTC, ETH, SOL beside each US stock close (`dat/trader.py`) | 10-minute average; WBTC, Wormhole SOL and USDC stand in for BTC, SOL and USD; replaced Coinbase 2027-01-01, whose terms bar publishing its prices |
| strategicethreserve.xyz | independent ETH holdings check | winding down since 2026-10-25; no replacement found (B17) |
| BitMine 10-Q and 10-K, ETH units | period-end check of the weekly releases, 0.1% (B17) | 5/31 and 8/31; add each new one |
| 13D, 13G, resale prospectuses (ten firms) | `data/capital/`: investors and holders | `dat/backers.py`; resale rows must sum to the registered total |
| SEC bulk 13F data sets | `data/capital/f13_*.csv` | `dat/f13.py`; quarterly, by hand; zips over the 25 MB client cap are streamed |

Capital map rules (docs/capital-map.md): every hand-typed term carries a quote the build finds in the filing; private people are
added up, not named; "inferred" marks this project's reading; never state an investor's profit.

## Rules

- Publish no price from a vendor whose terms bar it. Yahoo, Coinbase and CoinGecko were removed by 2027-01-02. The frozen
  January study keeps its own private inputs (`docs/research-protocol.md`) and publishes only results.
- EDGAR: every request sends `User-Agent: dat-accretion rbhavanzim@gmail.com` and stays under
  10 req/s (throttle 0.2s, so at most 5 req/s; decision O17). Cache raw filings in
  `data/raw/` (gitignored, rebuildable).
- Parse 8-K tables by row label, never by position. An unknown label raises; never skip a row
  silently.
- Every actions.csv row carries `filing_url`. A number on the page must trace to a filing.
- No synthetic fallback data. If a source fails, fail loudly.
- The KPI snapshot saves the raw JSON for each day too (`data/kpi/<date>.json`), since the API
  keeps no history and Step 0 may need fields the CSV drops.
- BitMine staking: weekly releases give staked ETH (often unchanged for weeks) and annualized
  projections only, never realized rewards. Decision (2026-09-25, revised the same day): no
  staking carry rows. "ETH acquired" equals the stated holdings change in 13 of 16 weeks, so a
  separate estimate double counts. The stated change is booked as the week's ETH change; the
  staking estimate (staked × 7-day yield × 7/365) is not booked. It is saved per week to
  data/staking.csv only to size the upward bias in BitMine S that the memo states
  (dat.balances.bmnr_s_bias). The page says BitMine's releases do not separate staking rewards
  from purchases.
- strategicethreserve.xyz check: compare rolled ETH at the week matching the site's
  `snapshotDate` (the site lags), print both dates. A snapshot over 6 weeks old is labeled STALE and passes
  (decided 2026-10-14: the site stopped updating BitMine after 8/23 and a fail froze every refresh); the 0.1%
  tolerance still fails.
  SharpLink (decided 2026-09-26): same 0.1% tolerance at the site's snapshotDate; the 6-week limit is measured
  against SharpLink's own last filed holdings date, not the calendar, so the check passes while SharpLink
  is not filing. The check prints how many days that filing is before today.
- STRC retirement price (decided): the 8-K's disclosed average where given, else the
  daily close; `avg_price` records which.
