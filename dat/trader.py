"""Match US stock closes to Coinbase candles ending at the exchange close and UTC midnight.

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

ROOT = Path(__file__).resolve().parents[1]
NY = ZoneInfo('America/New_York')
YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/{}?range=1y&interval={}'
COIN = 'https://api.exchange.coinbase.com/products/{}-USD/candles?granularity=3600'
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


def build(get=fetch, now=None):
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
    coins = {}
    start = min(x[0] for x in clock.values()) - 3600
    stop = max(x[1] for x in clock.values())
    for coin in sorted(set(COINS.values())):
        closes = {}
        for a in range(start, stop, 288 * 3600):
            b = min(stop, a + 288 * 3600)
            url = COIN.format(coin) + f'&start={iso(a)}&end={iso(b)}'
            for t, low, high, opening, close, volume in read(url):
                if a <= t < b and math.isfinite(close) and 0 < low <= close <= high and volume > 0:
                    closes[t + 3600] = close  # Coinbase timestamps mark the start of a bucket.
        coins[coin] = [[closes[end], closes[midnight]] for end, midnight in clock.values()]
    return dict(fetched=iso(now), sources=sources, days=list(clock),
                ends=[iso(end) for end, _ in clock.values()], stocks=stocks, coins=coins)


def refresh(path):
    panel = build()
    last = panel['days'][-1]
    if path.exists():
        prior = json.loads(path.read_text())
        if prior['days'][-1] > last:
            raise ValueError('Refusing to overwrite newer marks')
        if all(prior.get(k) == panel[k] for k in ('days', 'ends', 'stocks', 'coins')):
            print(f'Unchanged marks through {last}')
            return
    tmp = path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(panel, allow_nan=False, separators=(',', ':')) + '\n')
    tmp.replace(path)
    print(f"{len(panel['stocks'])} stocks through {last}, {len(panel['days'])} sessions")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', nargs='?', type=Path, default=ROOT / 'site/trader-prices.json')
    refresh(parser.parse_args().path)
