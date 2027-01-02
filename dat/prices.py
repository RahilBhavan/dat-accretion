"""Prices for the weekly engine -> data/prices.csv (date, ticker, close, source). stdlib only.

Every source here may be published and used commercially. Stocks: SEC closes, then IEX last trades (dat/closes.py). Coins:
ten-minute Uniswap averages ending at 00:00 UTC after the date, about four hours after the US close (dat/onchain.py).
Stock dates are missing when neither source has a price. Nothing fills them in.
"""
import csv, math, os, sys, datetime as dt

from dat import closes, onchain

START = dt.date(2026, 5, 25)
STOCKS = ['MSTR', 'STRC', 'STRK', 'STRF', 'STRD', 'BMNR', 'BMNP', 'SBET']
COINS = ['BTC', 'ETH']
FIELDS = ['date', 'ticker', 'close', 'source']
POOLS = 'Uniswap'
FINAL = 1800  # seconds until a block cannot be reorganised; Ethereum needs about 15 minutes


# No free stock price exists from December 12 to 22, 2026: the SEC file for that fortnight is due in mid-January 2027, and IEX
# was first collected for December 23. That one week reaches back to December 11. A newer price takes over once it is saved.
LONGER = {'2026-12-20': 9}


def limit(week):
    """The most days a price may predate this week's end."""
    return LONGER.get(str(week), 7)


def close_on_or_before(prices, ticker, date):
    """(date_used, close): last close for ticker on or before date; raises if none within limit(date) days.

    prices: rows of (date, ticker, close, ...) or dicts with those keys; dates ISO strings.
    """
    date = str(date)
    lo = (dt.date.fromisoformat(date) - dt.timedelta(days=limit(date))).isoformat()
    best = None
    for r in prices:
        d, t, c = (r['date'], r['ticker'], r['close']) if isinstance(r, dict) else r[:3]
        if t == ticker and lo <= d <= date and (best is None or d > best[0]):
            best = (d, float(c))
    if best is None:
        raise LookupError(f'{ticker}: no close in [{lo}, {date}]')
    return best


def preferred(prices, ticker, week, price_date):
    """(date, close) for a preferred at a week's price date, or (None, None) when no price is within the 7-day limit.
    The preferred may have traded on an earlier day than the common stock, so it keeps its own date (method.md)."""
    try:
        day, close = close_on_or_before(prices, ticker, week)
        if day > price_date:  # never newer than the common stock price it is compared with
            day, close = close_on_or_before([r for r in prices if (r['date'] if isinstance(r, dict) else r[0]) <= price_date],
                                            ticker, week)
    except LookupError:
        return None, None
    return day, close


def load(path='data/prices.csv'):
    with open(path, newline='') as f:
        return list(csv.DictReader(f))


def midnight(day):
    """The instant a day's coin price is taken: 00:00 UTC on the next day."""
    return int(dt.datetime.combine(dt.date.fromisoformat(day) + dt.timedelta(days=1), dt.time(), dt.timezone.utc).timestamp())


def coins(saved, now, start=START, marks=onchain.marks):
    """[(date, coin, usd, source)] for every finished UTC day. Past blocks never change, so saved pool prices are kept."""
    keep = {(r['date'], r['ticker']): float(r['close']) for r in saved if r['ticker'] in COINS and r.get('source') == POOLS}
    days, day = [], start
    while midnight(day.isoformat()) + FINAL <= now:
        days.append(day.isoformat())
        day += dt.timedelta(days=1)
    need = [d for d in days if any((d, c) not in keep for c in COINS)]
    found = marks([midnight(d) for d in need])
    return [(d, c, keep[d, c] if (d, c) in keep else found[midnight(d)][c], POOLS) for d in days for c in COINS]


def stocks(data_dir, start=START, iex=None):
    book = closes.book(data_dir, start.isoformat(), iex)
    if found := closes.jumps(book):
        raise ValueError(f'Possible split or bad price. Check, then add it to SPLITS in dat/closes.py: {found}')
    return [(d, t, p, source) for (d, t), (p, source) in book.items() if t in STOCKS]


def save(path, rows):
    with open(path, 'w', newline='') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(FIELDS)
        w.writerows(rows)


def main(data_dir='data', get=None, marks=onchain.marks, now=None):
    """Add newly posted SEC files, then rebuild prices.csv from the saved sources."""
    try:
        closes.update(data_dir, get)
    except (OSError, RuntimeError) as exc:  # the saved SEC prices still stand. A changed layout raises ValueError and stops
        print(f'::warning::SEC price files unavailable, using the saved ones ({exc})', file=sys.stderr)
    path = os.path.join(data_dir, 'prices.csv')
    now = now or dt.datetime.now(dt.timezone.utc).timestamp()
    rows = sorted(stocks(data_dir) + coins(load(path) if os.path.exists(path) else [], now, marks=marks))
    for t in STOCKS + COINS:
        mine = [r for r in rows if r[1] == t]
        if not mine:  # before the save, so a source that returned nothing leaves the old file whole
            raise SystemExit(f'{t}: no rows')
        print(f'{t:5} {len(mine):4} rows {mine[0][0]} .. {mine[-1][0]} ({mine[-1][3]})')
    if any(not (math.isfinite(r[2]) and r[2] > 0) for r in rows):
        raise ValueError('Unusable price')
    # A price may be replaced, as when the SEC close arrives, but never disappear.
    have = {r[:2] for r in rows}
    lost = [(r['date'], r['ticker']) for r in (load(path) if os.path.exists(path) else []) if r.get('source') and (r['date'], r['ticker']) not in have]
    if lost:
        raise ValueError(f'{len(lost)} saved prices would be lost, first {min(lost)}')
    save(path, rows)
    print(f'wrote {len(rows)} rows to {path}')
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:2]))
