"""Match holdings and quoted closes without carrying an irregular filer forward."""
from datetime import date
from math import isclose, isfinite


def common_dates(rows, firms, sessions):
    """Sessions are observed listed-market dates. Reject ambiguous revisions."""
    by_firm = {firm: set() for firm in firms}
    seen = set()
    for row in rows:
        firm, end = row['firm'], row['week_end']
        if firm not in by_firm:
            continue
        if (firm, end) in seen:
            raise ValueError(f'{firm} {end}: reconcile duplicate or restated holdings first')
        seen.add((firm, end))
        quote = row.get('price_date')
        if not quote or quote != max((d for d in sessions if d <= end), default=None):
            continue
        # Allow a three-day weekend. Longer closures need manual verification.
        if (date.fromisoformat(end) - date.fromisoformat(quote)).days <= 3:
            by_firm[firm].add((end, quote))
    return sorted(set.intersection(*by_firm.values()))


def validate_snapshot(weekly, stated, prices):
    sessions = {r['date'] for r in prices if r['ticker'] in ('MSTR', 'SBET', 'BMNR')}
    firms = ('MSTR', 'BMNR', 'SBET')
    keys = [(r['firm'], r['week_end']) for r in stated]
    if len(set(keys)) != len(keys) or set(keys) != {(r['firm'], r['week_end']) for r in weekly}:
        raise ValueError('Missing or repeated holdings. Reconcile filing revisions before comparing.')
    for firm in firms:
        valid = common_dates(weekly, [firm], sessions)
        if not valid or len(valid) != sum(r['firm'] == firm for r in weekly):
            raise ValueError(f'{firm}: missing or stale quote. Check trading calendar before comparing.')
    quotes = {}
    for record in prices:
        key = record['ticker'], record['date']
        if key in quotes:
            raise ValueError(f'Duplicate price for {key}')
        quotes[key] = float(record['close'])
    for row in weekly:
        firm, day = row['firm'], row['price_date']
        if day != session(row['week_end']):
            raise ValueError(f'{firm}: stale market session {day}')
        expected = {firm: float(row['s']), 'BTC' if firm == 'MSTR' else 'ETH': float(row['p'])}
        # The initial BMNP offering used an issue price before trading began.
        if issue(row):
            if float(row['q']) != .8:
                raise ValueError('BMNP issue price was $80')
        elif firm == 'MSTR' or (firm == 'BMNR' and row['week_end'] > '2026-06-14'):
            expected['STRC' if firm == 'MSTR' else 'BMNP'] = float(row['q']) * 100
        elif row.get('q') and firm == 'BMNR':
            raise ValueError('Unexpected preferred price before issue')
        for ticker, value in expected.items():
            if not isfinite(value) or value <= 0 or not isclose(quotes.get((ticker, day), 0), value):
                raise ValueError(f'{ticker} {day}: missing or inconsistent close')
    return common_dates(weekly, firms, sessions)


def issue(row):
    return row['firm'] == 'BMNR' and row['week_end'] == '2026-06-14'


def validate_metrics(row, state):
    """Check the published values against the independently rolled state."""
    for field, key, tolerance in [('m','mnav',5.01e-7), ('n','n',1e-11)]:
        if not isclose(float(row[field]), state[key], abs_tol=tolerance):
            raise ValueError(f"{row['firm']} {row['week_end']}: inconsistent {field}")


# NYSE calendar through the research horizon. 2026 coverage begins May 25.
# https://www.nyse.com/trade/hours-calendars
CLOSED = set("""2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25
2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05
2027-09-06 2027-11-25 2027-12-24""".split())


def session(end):
    from datetime import timedelta
    d = date.fromisoformat(end)
    if not '2026-05-25' <= end <= '2027-12-31':
        raise ValueError(f'Extend verified trading calendar for {end}')
    while d.weekday() >= 5 or d.isoformat() in CLOSED:
        d -= timedelta(days=1)
    return d.isoformat()
