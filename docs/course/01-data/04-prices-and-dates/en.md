# Prices and Price Dates

> A weekly number needs one price per ticker, all from the same moment. Pick the moment once and apply it to every ticker.

**Type:** Build
**Files:** `dat/prices.py`, `dat/balances.py` (`build()`), `tests/test_prices.py`, `data/prices.csv`, `data/weekly.csv`
**Prerequisites:** 00-03, 01-03
**Time:** ~25 minutes

## Learning Objectives

- Say where each price comes from and why the project may publish it
- Explain why an SEC price belongs to the session before its settlement date
- Find the price date for any week end and reproduce p, s and q in `data/weekly.csv` from `data/prices.csv`
- Explain why a missing price stays missing

## The Problem

The ruler (lesson 00-03) mixes three prices each week: the coin price p, the common share price s, and the preferred price q (its price over its $100 notional). Most of Strategy's weeks end on a Sunday, and the stock market is closed on weekends. Bitcoin trades every day.

If p comes from Sunday and s from Friday, m = s / (p·n) compares two different moments, and every week carries a weekend move in the coin price that no action caused.

A second problem is permission. Most price feeds do not let you republish their data on a site that charges. The project first used two such feeds and replaced them on 2027-01-02.

## The Concept

- **SEC closes.** The SEC posts a file of failed stock deliveries twice a month. Each row has a settlement date, a ticker and "closing price on previous day". SEC content may be copied and distributed. A stock appears only on days it has an open fail, so dates are missing.
- **IEX last trades.** One exchange posts its full trade record for free. Its last trade is not the official close, so the project uses it only until the SEC price arrives, and only when it happened within two minutes of the close.
- **Coins.** The ten-minute average price in public Ethereum pools, ending at 00:00 UTC on the next day, about 4 hours after the US close.
- **Price date** for a week: the latest day on or before `week_end`, at most 7 days back, with a price for the firm's own common stock. The coin uses that same date.
- **q** uses the preferred's latest price on or before the price date, and keeps its own date in `q_date`. With none within 7 days, q is blank.

```mermaid
flowchart LR
  W[week_end, a Sunday] --> M[latest MSTR price within 7 days]
  M --> PD[price_date]
  PD --> S[s = MSTR price]
  PD --> P[p = BTC price for price_date]
  PD --> Q[latest STRC price on or before price_date]
  Q --> QD[q = STRC / 100, q_date]
```

## Build It

### Step 1: Date the SEC price

From `dat/closes.py`, a price belongs to the trading session before the settlement date:

```python
def previous_session(day):
    day = dt.date.fromisoformat(str(day)) - dt.timedelta(days=1)
    while not is_session(day):
        day -= dt.timedelta(days=1)
    return day.isoformat()
```

A Monday settlement gives Friday's close. The holiday list keeps Thanksgiving from being read as a trading day.

### Step 2: Choose between the sources

`closes.book()` loads the IEX trades first, drops any over two minutes old, then lets the SEC price replace them. Under $1 the IEX price is kept, because the SEC rounds to cents.

### Step 3: Look back, but not far

`close_on_or_before()` looks back up to 7 days and raises past that. `preferred()` uses it for q and returns nothing instead of raising, so a week can have a break-even with no preferred price.

### Step 4: Walk one week

From the repo root:

```
.venv/bin/python -c "
import csv
week = '2026-06-21'
rows = [r for r in csv.DictReader(open('data/prices.csv')) if '2026-06-16' <= r['date'] <= week and r['ticker'] in ('MSTR','STRC','BTC')]
for r in rows: print(r['date'], r['ticker'], r['close'], r['source'])
w = next(r for r in csv.DictReader(open('data/weekly.csv')) if r['firm']=='MSTR' and r['week_end']==week)
print({k: w[k] for k in ('week_end','price_date','p','s','q','q_date')})
"
```

```
2026-06-16 BTC 65537.64 Uniswap
2026-06-17 BTC 64348.5 Uniswap
2026-06-17 MSTR 116.56 SEC
2026-06-17 STRC 89.0 SEC
2026-06-18 BTC 62815.18 Uniswap
2026-06-18 MSTR 112.53 SEC
2026-06-19 BTC 63284.88 Uniswap
2026-06-20 BTC 64132.92 Uniswap
2026-06-21 BTC 63192.3 Uniswap
{'week_end': '2026-06-21', 'price_date': '2026-06-18', 'p': '62815.18', 's': '112.53', 'q': '0.89', 'q_date': '2026-06-17'}
```

BTC has a price every day. MSTR's last price that week is Thursday 06-18, because the market was closed on 06-19. The SEC has no STRC row for 06-18, so q uses 06-17 and says so.

## Use It

- `data/weekly.csv` stores `price_date` and `q_date`, so any row can be checked against `data/prices.csv`.
- The engine's `price` step revalues last week's balances at this week's p, so the weekly coin move is measured between two price dates.
- STRC retirements use the 8-K's disclosed average price where given, else the daily price; `avg_price` records which (decision S9).

## Ship It

`python -m dat.prices` needs network. The offline check:

```
.venv/bin/python -m pytest -q tests/test_prices.py tests/test_closes.py
```

## Decisions

```widget
decisions P5,P6,P7,R10,S9
```

## Exercises

1. **Run it.** Pick the BitMine week ending 2026-09-20. Show from `data/prices.csv` why its q is blank.
2. **Modify it.** In a copy of `data/prices.csv`, delete the 2026-06-18 BTC row and run `build()` from `dat/balances.py` on the MSTR rows. Write down the error it raises and which rule it enforces.
3. **Extend it.** Write a check that, for every row of `data/weekly.csv`, confirms `price_date` is the latest date on or before `week_end` with a price for the firm's own common stock. Run it on all three firms.
