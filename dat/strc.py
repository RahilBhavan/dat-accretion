"""STRC filed flows and stated dividend rates. Market volume is left out: no free source covers the whole market."""
import datetime as dt
import sys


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


def monitor(weeks):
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
        rows, pending = pending, []

        def amount(action, field, ticker='STRC'):
            return sum(a[field] for a in rows if a['action'] == action and a['ticker'] == ticker)

        issued = amount('issue_pref', 'units') / 100
        proceeds = amount('issue_pref', 'usd')
        retired = amount('retire_pref', 'units') / 100
        price = proceeds / issued if issued else None
        streak = streak + 1 if full and issued and 99 <= price <= 101 else 0
        w['market'] = dict(issued=issued, retired=retired, proceeds=proceeds,
                           netPrice=price, streak=streak, buys=amount('buy_coin', 'usd', 'BTC'))
        for start, end, rate, source in NOTICES:
            if start <= day <= end:
                w['market'].update(rate=rate, notice='https://www.sec.gov/Archives/edgar/data/1050446/' + source)
                break
        previous = day


if __name__ == '__main__':
    if '--due' in sys.argv:  # prints the reminder, if any, for the refresh workflow
        print(due() or '')
