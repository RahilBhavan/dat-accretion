"""Reprice the last balance at complete, same-date closes, independently of the filing refresh."""
import datetime as dt
import math
import os
import sys
from dat.observation import session

from dat import prices
from dat.engine import state_net


def closes(path, live=False):
    """{date: {ticker: price}}. Live adds newer IEX, SEC and pool prices without changing a saved one."""
    book = {}
    for row in prices.load(path):
        book.setdefault(row['date'], {})[row['ticker']] = float(row['close'])
    if not live:
        return book
    folder = os.path.dirname(path)
    fresh = prices.stocks(folder, iex=os.getenv('DAT_IEX'))  # pages.yml passes the nightly file from the data branch
    try:
        fresh += prices.coins(prices.load(path), dt.datetime.now(dt.timezone.utc).timestamp())
    except (OSError, ValueError) as exc:
        print(f'::warning::Newer coin prices unavailable, using the committed ones ({exc})', file=sys.stderr)
    for day, ticker, value, _ in fresh:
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
        return f'Prices are complete through {through}.'
    return f'{len(missing)} sessions through {through} lack a free price. The latest is {missing[-1]}.'
