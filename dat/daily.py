"""Reprice the last balance at complete, same-date closes, independently of the filing refresh."""
import datetime as dt
import math
import sys
from dat.observation import session

from dat import prices
from dat.engine import state_net


def closes(path, live=False):
    """Keep the committed series as a fallback. Never overwrite a filed input or mix dates."""
    book = {}
    for row in prices.load(path):
        book.setdefault(row['date'], {})[row['ticker']] = float(row['close'])
    if not live:
        return book

    today = dt.datetime.now(dt.timezone.utc).date()
    # >90 days requests daily, rather than hourly, observations from CoinGecko.
    start = today - dt.timedelta(days=92)
    for tickers in (['MSTR', 'STRC', 'BTC'], ['BMNR', 'BMNP', 'ETH']):
        try:
            fresh = prices.fetch(start=start, only=tickers)
        except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
            print(f'::warning::{tickers[0]} quotes unavailable, using committed closes ({exc})', file=sys.stderr)
            continue
        for day, ticker, value in fresh:
            if day < today.isoformat() and math.isfinite(value) and value > 0:
                book.setdefault(day, {}).setdefault(ticker, value)
    return book


def reprice(book, firm, info, week, state):
    """Only the two preferred rotations. SharpLink has no preferred or intervening balance estimates."""
    pref, coin = info['pref'], info['coin']
    rows = []
    for day, quotes in sorted(book.items()):
        if day <= week or day != session(day) or not all(0 < quotes.get(t, 0) < math.inf for t in (firm, pref, coin)):
            continue
        s, p = quotes[firm], quotes[coin]
        try:
            net = state_net({**state, 's': s, 'p': p})
        except ZeroDivisionError:  # net reserve exhausted
            continue
        if net['n'] > 0:
            rows.append(dict(date=day, s=s, p=p, close=quotes[pref], m=net['mnav']))
    return rows


def coverage(book, firm, info, week, through):
    required = (firm, info['pref'], info['coin'])
    missing = []
    day = dt.date.fromisoformat(week)
    while day < through:
        day += dt.timedelta(days=1)
        label = day.isoformat()
        if session(label) != label:
            continue
        absent = [t for t in required if not 0 < book.get(label, {}).get(t, 0) < math.inf]
        if absent:
            missing.append(label + ' ' + ', '.join(absent))
    if not missing:
        return f'All expected sessions complete through {through}.'
    return f'{len(missing)} incomplete sessions through {through}. Latest missing inputs on {missing[-1]}.'
