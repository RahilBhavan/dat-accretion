"""Match holdings and quoted closes without carrying an irregular filer forward."""
from datetime import date
from math import isclose, isfinite


MATCHED = 3  # firms are compared side by side only on a price at most one long weekend old


def common_dates(rows, firms, sessions, age=MATCHED):
    """(holdings date, price date) pairs every firm shares. Reject ambiguous revisions."""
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
        # `sessions` are the days this stock has a price. The mark must be the latest of them, and no older than the limit.
        days = sessions.get(firm, ()) if isinstance(sessions, dict) else sessions
        if not quote or quote != max((d for d in days if d <= end), default=None):
            continue
        if (date.fromisoformat(end) - date.fromisoformat(quote)).days <= age:
            by_firm[firm].add((end, quote))
    return sorted(set.intersection(*by_firm.values()))


def validate_snapshot(weekly, stated, prices):
    from dat.prices import limit, preferred
    firms = ('MSTR', 'BMNR', 'SBET')
    sessions = {f: {r['date'] for r in prices if r['ticker'] == f} for f in firms}
    keys = [(r['firm'], r['week_end']) for r in stated]
    if len(set(keys)) != len(keys) or set(keys) != {(r['firm'], r['week_end']) for r in weekly}:
        raise ValueError('Missing or repeated holdings. Reconcile filing revisions before comparing.')
    for firm in firms:
        rows = [r for r in weekly if r['firm'] == firm]
        if not rows or not all(common_dates([r], [firm], sessions, limit(r['week_end'])) for r in rows):
            raise ValueError(f'{firm}: missing or stale quote. Check trading calendar before comparing.')
    quotes = {}
    for record in prices:
        key = record['ticker'], record['date']
        if key in quotes:
            raise ValueError(f'Duplicate price for {key}')
        quotes[key] = float(record['close'])
    for row in weekly:
        firm, day = row['firm'], row['price_date']
        if day != session(day):
            raise ValueError(f'{firm}: {day} was not a trading day')
        expected = {(firm, day): float(row['s']), ('BTC' if firm == 'MSTR' else 'ETH', day): float(row['p'])}
        pref = {'MSTR': 'STRC', 'BMNR': 'BMNP'}.get(firm)
        quoted = row.get('q_date') or ''
        # The initial BMNP offering used an issue price before trading began.
        if issue(row):
            if float(row['q']) != .8:
                raise ValueError('BMNP issue price was $80')
        elif bool(row.get('q')) != bool(quoted):
            raise ValueError(f'{firm} {row["week_end"]}: a preferred price needs its date')
        else:
            unissued = firm == 'BMNR' and row['week_end'] <= '2026-06-14'
            best, close = preferred(prices, pref, row['week_end'], day) if pref and not unissued else (None, None)
            if (best or '') != quoted:
                raise ValueError(f'{firm} {row["week_end"]}: {pref} should be dated {best or "blank"}, not {quoted or "blank"}')
            if quoted:
                expected[pref, quoted] = float(row['q']) * 100
        for (ticker, when), value in expected.items():
            if not isfinite(value) or value <= 0 or not isclose(quotes.get((ticker, when), 0), value, rel_tol=1e-7):
                raise ValueError(f'{ticker} {when}: missing or inconsistent close')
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
