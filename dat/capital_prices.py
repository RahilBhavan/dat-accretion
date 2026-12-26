"""Refresh the capital map's frozen Yahoo quote history, separately from the weekly engine."""
import csv
import datetime as dt
import math
import os

from dat.backers import FIRMS, OUT
from dat.prices import YAHOO_URL, get_json, yahoo_rows

START = '2025-04-01'
END = '2026-12-24'
# Date and multiplier to translate one pre-split share price to the current basis.
SPLITS = {
    'SBET': [('2025-05-06', 12)],
    'DFDV': [('2025-05-21', 1 / 7)],
    'ASST': [('2026-02-06', 20)],
    'NAKA': [('2026-05-22', 40)],
    'HSDT': [('2025-05-02', 15), ('2025-07-01', 50)],
}


def adjusted(firm, day, price):
    return price * math.prod(k for when, k in SPLITS.get(firm, []) if when > day)


def fetch(firm):
    start, end = [int(dt.datetime.fromisoformat(day).replace(tzinfo=dt.timezone.utc).timestamp())
                  for day in (START, END)]
    payload = get_json(YAHOO_URL.format(firm, start, end + 86400) + '&events=splits')
    result = payload['chart']['result'][0]
    events = result.get('events', {}).get('splits', {})
    splits = sorted((dt.datetime.fromtimestamp(s['date'], dt.timezone.utc).date().isoformat(),
                     s['denominator'] / s['numerator']) for s in events.values())
    if splits != SPLITS.get(firm, []) or result['meta']['symbol'] != firm or result['meta']['currency'] != 'USD':
        raise ValueError(f'Review {firm} symbol, currency or splits: {splits}')
    rows = yahoo_rows(payload, firm)
    days = [day for day, _, _ in rows]
    if not days or days != sorted(set(days)) or days[-1] != END or days[0] < START:
        raise ValueError(f'Check dates for {firm}')
    for day, _, close in rows:
        if not math.isfinite(close) or close <= 0:
            raise ValueError((firm, day, close))
        yield firm, day, round(close, 6)


if __name__ == '__main__':
    history = [row for firm in FIRMS for row in fetch(firm)]
    with open(os.path.join(OUT, 'daily.csv'), 'w', newline='') as file:
        writer = csv.writer(file, lineterminator='\n')
        writer.writerow(['firm', 'date', 'close'])
        writer.writerows(history)
    print(len(history), 'daily closes')
