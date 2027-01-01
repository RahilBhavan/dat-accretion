"""STRC share volume and filed flows. Volume covers the same sessions as MSTR."""
import csv
import datetime as dt
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

from dat.prices import START, YAHOO_URL, get_json, yahoo_rows


def volume_rows(payload, now=None):
    result = payload['chart']['result'][0]
    zone = ZoneInfo(result['meta']['exchangeTimezoneName'])
    settled = {row[0] for row in yahoo_rows(payload, 'STRC', now)}
    for stamp, volume in zip(result['timestamp'], result['indicators']['quote'][0]['volume'], strict=True):
        day = dt.datetime.fromtimestamp(stamp, zone).date().isoformat()
        if day in settled and type(volume) is int and volume >= 0:
            yield day, volume


def aggregate(dates, sessions, rows):
    """Group complete exchange sessions into reported periods before publishing."""
    for previous, day in zip(dates, dates[1:]):
        days = {d for d in sessions if previous < d <= day}
        if days and days <= rows.keys():
            yield (previous, day), sum(rows[d] for d in days)


def refresh(directory='data', prices=None):
    from dat.playbook import partial
    start = dt.datetime.combine(START, dt.time(), dt.timezone.utc)
    url = YAHOO_URL.format('STRC', int(start.timestamp()), int(dt.datetime.now(dt.timezone.utc).timestamp()))
    root = Path(directory)
    path = root / 'strc_volume.csv'
    with (root / 'stated.csv').open() as f:
        dates = sorted(r['week_end'] for r in csv.DictReader(f)
                       if r['firm'] == 'MSTR' and not partial('MSTR', r['week_end']))
    if prices is None:
        with (root / 'prices.csv').open() as f:
            prices = list(csv.reader(f))
    sessions = {d for d, t, _ in prices if t == 'MSTR'}
    rows = dict(aggregate(dates, sessions, dict(volume_rows(get_json(url)))))
    if not rows:
        raise ValueError('No complete STRC periods')
    for key, value in saved(path).items():
        if key in zip(dates, dates[1:]):
            rows.setdefault(key, value)
    temp = path.with_suffix('.csv.new')
    with temp.open('w', newline='') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow(['after', 'week_end', 'shares'])
        for (previous, day), value in sorted(rows.items()):
            writer.writerow([previous, day, value])
    temp.replace(path)


def saved(path):
    if not path.exists():
        return {}
    with path.open() as f:
        return {(r['after'], r['week_end']): int(r['shares']) for r in csv.DictReader(f)}


# Strategy dividend notices. Never infer a new coupon from a market price.
NOTICES = [
    ('2026-06-01', '2026-06-30', .115, '000119312526249768/mstr-20260530.htm'),
    ('2026-07-01', '2026-08-15', .12, '000119312526286871/mstr-20260629.htm'),
    ('2026-08-16', '2026-11-30', .12, '000119312526329565/mstr-20260803.htm'),
    ('2026-12-01', '2026-12-31', .12, '000119312526462151/mstr-20261116.htm'),
    ('2027-01-01', '2027-01-31', .12, '000119312526498519/mstr-20261215.htm'),
]


def due(today=None):
    """A message once the latest stated STRC rate is within three days of lapsing, else None."""
    until = dt.date.fromisoformat(NOTICES[-1][1])
    if (until - (today or dt.date.today())).days > 3:
        return None
    return (f'The stated STRC rate covers record dates to {until}. Add the next notice from Strategy\'s 8-K to NOTICES '
            'in dat/strc.py.')


def monitor(directory, weeks):
    volume = saved(Path(directory) / 'strc_volume.csv')
    streak = 0
    pending = []
    previous = weeks[0]['week_end']
    for w in weeks[1:]:
        day = w['week_end']
        pending.extend(w['flows'])
        if w['partial']:
            continue
        # A holiday can shift the filing cutoff one day without moving a trading session.
        interval = (dt.date.fromisoformat(day) - dt.date.fromisoformat(previous)).days
        full = 6 <= interval <= 8
        total = volume.get((previous, day)) if full else None
        rows, pending = pending, []

        def amount(action, field, ticker='STRC'):
            return sum(a[field] for a in rows if a['action'] == action and a['ticker'] == ticker)

        issued = amount('issue_pref', 'units') / 100
        proceeds = amount('issue_pref', 'usd')
        retired = amount('retire_pref', 'units') / 100
        price = proceeds / issued if issued else None
        streak = streak + 1 if full and issued and 99 <= price <= 101 else 0
        w['market'] = dict(volume=total, issued=issued, retired=retired, proceeds=proceeds,
                           netPrice=price, streak=streak, buys=amount('buy_coin', 'usd', 'BTC'))
        for start, end, rate, source in NOTICES:
            if start <= day <= end:
                w['market'].update(rate=rate, notice='https://www.sec.gov/Archives/edgar/data/1050446/' + source)
                break
        previous = day


if __name__ == '__main__':
    if '--due' in sys.argv:  # prints the reminder, if any, for the refresh workflow
        print(due() or '')
    else:
        refresh()
