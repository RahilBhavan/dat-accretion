"""Match US stock closes to coin prices at the exchange close and at UTC midnight (dat/onchain.py).

Run separately from the filing refresh. Never publish a partial or older panel on failure.
"""
import argparse
import datetime as dt
import json
import math
from pathlib import Path
import time
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from dat import onchain

ROOT = Path(__file__).resolve().parents[1]
NY = ZoneInfo('America/New_York')
YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/{}?range=1y&interval={}'
COINS = {'MSTR': 'BTC', 'BMNR': 'ETH', 'SBET': 'ETH', 'ASST': 'BTC', 'XXI': 'BTC',
         'NAKA': 'BTC', 'FWDI': 'SOL', 'HSDT': 'SOL', 'DFDV': 'SOL', 'UPXI': 'SOL'}


def fetch(url):
    for attempt in range(3):
        time.sleep(.25 * 2**attempt)
        try:
            with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0 DAT-Research/1.0'}), timeout=20) as r:
                return json.load(r)
        except OSError:
            if attempt == 2:
                raise


def iso(t):
    return dt.datetime.fromtimestamp(t, dt.UTC).isoformat().replace('+00:00', 'Z')


def unix(text):
    return int(dt.datetime.fromisoformat(text).timestamp())


def sessions(payload, now):
    periods = payload['chart']['result'][0]['meta']['tradingPeriods']
    result = {}
    for (period,) in periods:
        t = period['end']
        end = dt.datetime.fromtimestamp(t, NY)
        if t % 3600 or end.hour not in (13, 16):
            raise ValueError(f'Unexpected exchange close {end}')
        midnight = int(dt.datetime.combine(end.date() + dt.timedelta(days=1), dt.time(), dt.UTC).timestamp())
        if midnight <= now:
            result[end.date().isoformat()] = (t, midnight)
    if len(result) < 180:
        raise ValueError('Missing session history')
    return dict(sorted(result.items())[-180:])


def equities(payload, symbol):
    info = payload['chart']['result'][0]
    if info['meta']['symbol'] != symbol or info['meta']['currency'] != 'USD':
        raise ValueError(f'Unexpected instrument for {symbol}')
    return {dt.datetime.fromtimestamp(t, NY).date().isoformat(): p
            for t, p in zip(info['timestamp'], info['indicators']['quote'][0]['close'], strict=True)
            if p is not None and math.isfinite(p) and p > 0}


def known(prior, clock):
    """Coin marks already saved for the same close, from the same source. Past blocks never change."""
    if not prior or prior.get('coinSource') != onchain.SOURCE:
        return {}
    saved = {d: (unix(end), i) for i, (d, end) in enumerate(zip(prior['days'], prior['ends']))}
    return {t: {coin: series[saved[d][1]][k] for coin, series in prior['coins'].items()}
            for d, pair in clock.items() if d in saved and saved[d][0] == pair[0] for k, t in enumerate(pair)}


def build(get=fetch, now=None, prior=None, marks=onchain.marks):
    now = int(time.time()) if now is None else now
    sources = []

    def read(url):
        sources.append(url)
        return get(url)

    clock = sessions(read(YAHOO.format('MSTR', '1h')), now)
    stocks = {}
    for symbol in COINS:
        bars = equities(read(YAHOO.format(symbol, '1d')), symbol)
        if missing := clock.keys() - bars.keys():
            raise ValueError(f'{symbol} missing closes {sorted(missing)}')
        stocks[symbol] = [bars[day] for day in clock]
    found = known(prior, clock)
    found |= marks([t for pair in clock.values() for t in pair if t not in found])
    coins = {coin: [[found[end][coin], found[midnight][coin]] for end, midnight in clock.values()]
             for coin in sorted(set(COINS.values()))}
    if not all(math.isfinite(x) and x > 0 for series in coins.values() for pair in series for x in pair):
        raise ValueError('Unusable coin price')
    return dict(fetched=iso(now), sources=sources + onchain.LINKS, coinSource=onchain.SOURCE, days=list(clock),
                ends=[iso(end) for end, _ in clock.values()], stocks=stocks, coins=coins)


def refresh(path, recheck=False):
    prior = json.loads(path.read_text()) if path.exists() else None
    panel = build(prior=None if recheck else prior)
    last = panel['days'][-1]
    if prior:
        if prior['days'][-1] > last:
            raise ValueError('Refusing to overwrite newer marks')
        if all(prior.get(k) == panel[k] for k in ('days', 'ends', 'stocks', 'coins', 'coinSource')):
            print(f'Unchanged marks through {last}')
            return
    tmp = path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(panel, allow_nan=False, separators=(',', ':')) + '\n')
    tmp.replace(path)
    print(f"{len(panel['stocks'])} stocks through {last}, {len(panel['days'])} sessions")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', nargs='?', type=Path, default=ROOT / 'site/trader-prices.json')
    parser.add_argument('--recheck', action='store_true', help='Ask the chain for every coin price again, ignoring saved ones')
    args = parser.parse_args()
    refresh(args.path, args.recheck)
