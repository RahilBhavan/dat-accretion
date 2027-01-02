"""Price fields of site/market.json, rebuilt from data/prices.csv. The Treasury yield and its date stay hand-reviewed."""
import json
import sys
from pathlib import Path

from dat.closes import is_session
from dat.prices import load

PREFERRED = ('STRF', 'STRC', 'STRK', 'STRD', 'BMNP')


def session_numbers(first, last):
    """{date: number} counting trading sessions, so a browser can tell a one-session move from a longer one."""
    from datetime import date, timedelta
    day, out = date.fromisoformat(first), {}
    while day.isoformat() <= last:
        if is_session(day):
            out[day.isoformat()] = len(out)
        day += timedelta(days=1)
    return out


def build(market, prices):
    series = sorted((r['date'], float(r['close'])) for r in prices if r['ticker'] == 'MSTR')
    number = session_numbers(series[0][0], series[-1][0])
    preferred = {}
    for t in PREFERRED:  # each preferred keeps the date of its own latest price
        day, price = max((r['date'], float(r['close'])) for r in prices if r['ticker'] == t)
        preferred[t] = {'price': price, 'date': day}
    return dict(market, date=series[-1][0], spot=series[-1][1], preferred=preferred,
                history=[[d, p, number[d]] for d, p in series], source='data/prices.csv')


def main(data_dir='data', path='site/market.json'):
    path = Path(path)
    market = build(json.loads(path.read_text()), load(f'{data_dir}/prices.csv'))
    path.write_text(json.dumps(market, allow_nan=False, separators=(',', ':')) + '\n')
    print(f"{path}: MSTR {market['spot']} on {market['date']}, {len(market['history'])} prices")
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
