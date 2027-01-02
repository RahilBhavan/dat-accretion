"""Match stock prices (dat/closes.py) to coin prices at the exchange close and at UTC midnight (dat/onchain.py).

Run separately from the filing refresh. Never publish a partial or older panel on failure.
"""
import argparse
import datetime as dt
import json
import math
from pathlib import Path
import time
from zoneinfo import ZoneInfo

from dat import closes, onchain
from dat.iex import ATTRIBUTION

IEX = 'https://www.iex.io/legal/hist-data-terms'
STOCK_SOURCE = ('S: closing price from the SEC fails-to-deliver files, split-adjusted. I: last trade on IEX, not the official '
                'close, used until the SEC price is posted. -: no free price that day')

ROOT = Path(__file__).resolve().parents[1]
NY = ZoneInfo('America/New_York')
SESSIONS = 300
# 13:00 closes in the NYSE calendar. Every other session ends at 16:00 New York.
EARLY = {'2025-07-03', '2025-11-28', '2025-12-24', '2026-11-27', '2026-12-24', '2027-11-26'}
COINS = {'MSTR': 'BTC', 'BMNR': 'ETH', 'SBET': 'ETH', 'ASST': 'BTC', 'XXI': 'BTC',
         'NAKA': 'BTC', 'FWDI': 'SOL', 'HSDT': 'SOL', 'DFDV': 'SOL', 'UPXI': 'SOL'}


def iso(t):
    return dt.datetime.fromtimestamp(t, dt.UTC).isoformat().replace('+00:00', 'Z')


def unix(text):
    return int(dt.datetime.fromisoformat(text).timestamp())


def session_end(day):
    return int(dt.datetime.combine(dt.date.fromisoformat(day), dt.time(13 if day in EARLY else 16), NY).timestamp())


def sessions(last, count=SESSIONS):
    """{day: (close, next 00:00 UTC)} for the `count` sessions ending on `last`."""
    days, day = [last], last
    while len(days) < count:
        day = closes.previous_session(day)
        days.append(day)
    midnight = lambda d: int(dt.datetime.combine(dt.date.fromisoformat(d) + dt.timedelta(days=1), dt.time(), dt.UTC).timestamp())
    return {d: (session_end(d), midnight(d)) for d in reversed(days)}


def known(prior, clock):
    """Coin marks already saved for the same close, from the same source. Past blocks never change."""
    if not prior or prior.get('coinSource') != onchain.SOURCE:
        return {}
    saved = {d: (unix(end), i) for i, (d, end) in enumerate(zip(prior['days'], prior['ends']))}
    return {t: {coin: series[saved[d][1]][k] for coin, series in prior['coins'].items()}
            for d, pair in clock.items() if d in saved and saved[d][0] == pair[0] for k, t in enumerate(pair)}


def build(data_dir=ROOT / 'data', now=None, prior=None, marks=onchain.marks):
    """Stock prices by session, null where no free source has one, beside coin prices at the same instant."""
    now = int(time.time()) if now is None else now
    book = closes.book(str(data_dir))
    if found := closes.jumps(book):
        raise ValueError(f'Possible split or bad price: {found}')
    last = max((d for d, t in book if t in COINS and session_end(d) < now), default=None)
    if last is None:
        raise ValueError('No stock prices')
    clock = sessions(last)
    if max(midnight for _, midnight in clock.values()) + 900 > now:
        raise ValueError('The latest session has no midnight price yet')
    stocks = {t: [book[d, t][0] if (d, t) in book else None for d in clock] for t in COINS}
    origin = {t: ''.join(book[d, t][1][0] if (d, t) in book else '-' for d in clock) for t in COINS}
    for t, row in stocks.items():
        if sum(p is not None for p in row) < 60:
            raise ValueError(f'{t}: fewer than 60 prices')
    found = known(prior, clock)
    found |= marks([t for pair in clock.values() for t in pair if t not in found])
    coins = {coin: [[found[end][coin], found[midnight][coin]] for end, midnight in clock.values()]
             for coin in sorted(set(COINS.values()))}
    if not all(math.isfinite(x) and x > 0 for series in coins.values() for pair in series for x in pair):
        raise ValueError('Unusable coin price')
    return dict(fetched=iso(now), sources=[closes.PAGE, IEX] + onchain.LINKS, coinSource=onchain.SOURCE,
                stockSource=STOCK_SOURCE, credit=ATTRIBUTION, days=list(clock), ends=[iso(end) for end, _ in clock.values()],
                stocks=stocks, origin=origin, coins=coins)


def refresh(path, recheck=False):
    prior = json.loads(path.read_text()) if path.exists() else None
    panel = build(prior=None if recheck else prior)
    last = panel['days'][-1]
    if prior:
        # A panel from another stock source, such as the one this replaced, never blocks or seeds the new one.
        if prior.get('stockSource') == panel['stockSource'] and prior['days'][-1] > last:
            raise ValueError('Refusing to overwrite newer marks')
        if all(prior.get(k) == panel[k] for k in ('stockSource', 'days', 'ends', 'stocks', 'origin', 'coins', 'coinSource')):
            print(f'Unchanged marks through {last}')
            return
    tmp = path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(panel, allow_nan=False, separators=(',', ':')) + '\n')
    tmp.replace(path)
    print(f"{len(panel['stocks'])} stocks through {last}, {len(panel['days'])} sessions")
    for t, codes in panel['origin'].items():
        print(f"  {t}: {len(codes) - codes.count('-')} prices, {codes.count('I')} of them IEX")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', nargs='?', type=Path, default=ROOT / 'site/trader-prices.json')
    parser.add_argument('--recheck', action='store_true', help='Ask the chain for every coin price again, ignoring saved ones')
    args = parser.parse_args()
    refresh(args.path, args.recheck)
