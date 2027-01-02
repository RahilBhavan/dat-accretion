"""Stock prices that may be published: SEC closes, and IEX last trades for days the SEC has not posted yet. stdlib only.

SEC: the fails-to-deliver files give "CLOSING PRICE ON PREVIOUS DAY" for each security with an open fail. SEC content may be
copied and distributed without permission (https://www.sec.gov/about/privacy-information). A security with no fail that day has
no row, so dates are missing. Missing stays missing: nothing here interpolates. Files arrive two to four weeks late.

IEX: the last trade on that one exchange (dat/iex.py), not the official close. Used until the SEC price arrives.

    python -m dat.closes [data_dir]    # add newly posted SEC files to data/sec_closes.csv
"""
import csv
import datetime as dt
import io
import math
import os
import re
import sys
from zipfile import ZipFile

PAGE = 'https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data'
LISTED = ('MSTR', 'STRC', 'STRK', 'STRF', 'STRD', 'BMNR', 'BMNP', 'SBET', 'ASST', 'XXI', 'NAKA', 'FWDI', 'HSDT', 'DFDV', 'UPXI')
FIRST = '202504a'
FIELDS = ['date', 'ticker', 'close', 'settled', 'url']
IEX_AGE = 2.0  # minutes before the close. Older last trades missed the official close by up to 2.6% in December 2026
# The SEC prints two decimals, so a close under $1 can be off by more than half a percent. IEX is finer.
SEC_MIN = 1.0
# The SEC shows $1.00 on the first trading day after the Twenty One merger. The stock opened near $14, so this is no close.
PLACEHOLDER = {('2025-12-08', 'XXI')}
# NYSE full-day closings, April 2025 to December 2027 (https://www.nyse.com/trade/hours-calendars).
CLOSED = set("""2025-04-18 2025-05-26 2025-06-19 2025-07-04 2025-09-01 2025-11-27 2025-12-25
2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25
2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24""".split())
# Multiply a price from before the date by this factor to compare it with today's shares. Each date and factor matches the
# change in the SEC's as-traded closes (tests/test_closes.py). jumps() reports a later split that is missing here.
SPLITS = {
    'SBET': [('2025-05-06', 12)],
    'DFDV': [('2025-05-21', 1 / 7)],
    'ASST': [('2026-02-06', 20)],
    'NAKA': [('2026-05-22', 40)],
    'HSDT': [('2025-05-02', 15), ('2025-07-01', 50)],
}


def is_session(day):
    if not '2025-04-01' <= day.isoformat() <= '2027-12-31':
        raise ValueError(f'Extend the trading calendar for {day}')
    return day.weekday() < 5 and day.isoformat() not in CLOSED


def previous_session(day):
    day = dt.date.fromisoformat(str(day)) - dt.timedelta(days=1)
    while not is_session(day):
        day -= dt.timedelta(days=1)
    return day.isoformat()


def sec_rows(data, url):
    """[{date, ticker, close, settled, url}] for LISTED, from one zip. Prices are as traded, before any later split."""
    with ZipFile(io.BytesIO(data)) as z:
        names = [n for n in z.namelist() if not n.endswith('/') and not n.startswith('__MACOSX')]
        if len(names) != 1:
            raise ValueError(f'{url}: expected one file, found {names}')
        lines = z.read(names[0]).decode('latin-1').splitlines()
    if not lines[0].startswith('SETTLEMENT DATE|CUSIP|SYMBOL|QUANTITY') or not lines[0].rstrip().endswith('|PRICE'):
        raise ValueError(f'{url}: unexpected header {lines[0]!r}')
    out, settled = {}, set()
    for line in lines[1:]:
        part = line.split('|')
        if len(part) != 6 or not re.fullmatch(r'\d{8}', part[0]):
            continue  # trailer lines, and descriptions that contain the delimiter
        settled.add(part[0])
        if part[2] not in LISTED or part[5].strip() == '.':  # '.' means no price
            continue
        day = f'{part[0][:4]}-{part[0][4:6]}-{part[0][6:]}'
        if day <= '2025-04-01':
            continue
        price = float(part[5])
        if not (math.isfinite(price) and price > 0):
            raise ValueError(f'{url}: {part[2]} {day} price {part[5]!r}')
        key = previous_session(day), part[2]
        if key in out:
            raise ValueError(f'{url}: two rows for {key}')
        out[key] = dict(date=key[0], ticker=key[1], close=part[5].strip(), settled=day, url=url)
    if len(settled) < 7:
        raise ValueError(f'{url}: only {len(settled)} settlement dates')
    return [out[k] for k in sorted(out)]


def links(page):
    """{'202612a': url} for every half-month file the SEC lists."""
    found = re.findall(r'href="(/files/data/(?:other/)?fails-deliver-data/cnsfails(20\d{4}[ab])(?:_\d)?\.zip)"', page)
    if not found:
        raise ValueError(f'{PAGE}: no files listed')
    return {key: 'https://www.sec.gov' + path for path, key in found if key >= FIRST}


def read(path):
    if not os.path.exists(path):
        return []
    with open(path, newline='') as f:
        return list(csv.DictReader(f))


def write(path, fields, rows):
    with open(path + '.new', 'w', newline='') as f:
        w = csv.DictWriter(f, fields, lineterminator='\n', extrasaction='ignore')
        w.writeheader()
        w.writerows(rows)
    os.replace(path + '.new', path)


def update(data_dir='data', get=None):
    """Add every listed file not yet stored. A posted file is never fetched twice."""
    if get is None:
        from dat.edgar import client
        get = client.get
    path = os.path.join(data_dir, 'sec_closes.csv')
    rows = read(path)
    have = {r['url'] for r in rows}
    added = []
    for key, url in sorted(links(get(PAGE).decode('utf-8', 'replace')).items()):
        if url not in have:
            added += sec_rows(get(url), url)
            print(f'SEC prices {key}: added')
    if added:
        book = {(r['date'], r['ticker']): r for r in rows}
        for r in added:
            old = book.setdefault((r['date'], r['ticker']), r)
            if float(old['close']) != float(r['close']):
                raise ValueError(f"{r['ticker']} {r['date']}: SEC files disagree, {old['close']} and {r['close']}")
        write(path, FIELDS, [book[k] for k in sorted(book)])
    return len(added)


def adjusted(ticker, day, price):
    factor = math.prod(k for when, k in SPLITS.get(ticker, []) if when > day)
    return price if factor == 1 else round(price * factor, 6)


def book(data_dir='data', start='2025-04-01', iex=None):
    """{(date, ticker): (split-adjusted price, 'SEC' or 'IEX')}. `iex` names a newer IEX file than the saved one."""
    out = {}
    iex, sec = iex or os.path.join(data_dir, 'iex_closes.csv'), os.path.join(data_dir, 'sec_closes.csv')
    for path in (iex, sec):
        if not read(path):  # an empty source would silently delete every price that only it has
            raise ValueError(f'{path} is missing or empty')
    for r in read(iex):
        # A trade a few seconds past the bell is part of the close. Anything later is not.
        if r['last'] and -0.1 <= float(r['minutes_before_close']) <= IEX_AGE and r['date'] >= start:
            out[r['date'], r['symbol']] = adjusted(r['symbol'], r['date'], float(r['last'])), 'IEX'
    for r in read(sec):
        key = r['date'], r['ticker']
        if r['date'] >= start and key not in PLACEHOLDER and (float(r['close']) >= SEC_MIN or key not in out):
            out[key] = adjusted(r['ticker'], r['date'], float(r['close'])), 'SEC'
    return out


def jumps(prices, ratio=1.8, since='2026-01-01'):
    """Neighbouring prices, however far apart, that differ by a split-sized factor. An unlisted split must stop the build, not bend a chart.
    Real moves were larger than this in 2025, when several of these firms first bought coins, so that year is exempt."""
    last, out = {}, []
    for (day, ticker), (price, _) in sorted(prices.items()):
        if day < since:
            continue
        before = last.get(ticker)
        if before and max(price / before[1], before[1] / price) > ratio:
            out.append((ticker, *before, day, price))
        last[ticker] = day, price
    return out


if __name__ == '__main__':
    print(update(*sys.argv[1:2]), 'SEC prices added')
