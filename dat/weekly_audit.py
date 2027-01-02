"""A second calculation of each weekly balance and effect, in decimal, and the evidence behind each figure.

It checks the arithmetic, not the inputs: share counts and claims come from dat.engine.states, as in the engine.
dat.weekly_sources checks the filed amounts."""
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
import math
from pathlib import Path

from dat.engine import attribute, attribution_record, states, week_rows

from dat import balances, parse_mstr, weekly_sources
from dat.prices import LONGER

BUILDERS = {'MSTR': balances.build, 'BMNR': balances.build_bmnr, 'SBET': balances.build_sbet}
PREFERRED = {'MSTR': 'STRC', 'BMNR': 'BMNP'}
FIRST_BMNP_WEEK = '2026-06-14'  # BMNP was issued that week, before it traded
ANCHORS = {
    'MSTR': ['https://www.sec.gov/Archives/edgar/data/1050446/000105044626000044/mstr-20260630.htm',
             balances.Q3_10Q],
    'BMNR': [balances.BMNR_10Q, balances.BMNR_10K],
    'SBET': [balances.SBET_10Q, balances.SBET_10Q_Q3],
}
# Policy for the weekly report, measured from period end, including weekends and holidays.
# The free closes have gaps, so a price may be up to this many days older than the balance. dat.prices applies the same limit.
MAX_CLOSE_AGE = 7
WEEKLY_WARNING_DAYS = 10


def number(value):
    try:
        n = Decimal(str(value))
    except InvalidOperation as exc:
        raise ValueError(f'Invalid number {value!r}') from exc
    if not n.is_finite():
        raise ValueError(f'Nonfinite number {value!r}')
    return n


def unique(rows, *columns):
    index = {}
    for row in rows:
        key = tuple(row[k] for k in columns)
        if key in index:
            raise ValueError(f'Duplicate or conflicting {columns}: {key}')
        index[key] = row
    return index


def validate(weekly, balances_rows, stated, actions, prices, held, today):
    """Regenerate every balance and mark from the upstream tables, including the anchors."""
    weekly_sources.citations(actions, stated)
    marks = unique(prices, 'date', 'ticker')
    for (day, ticker), row in marks.items():
        if date.fromisoformat(day) > today or number(row['close']) <= 0:
            raise ValueError(f'{ticker} {day}: invalid close')
    statements = unique(stated, 'firm', 'week_end')
    weeks = unique(weekly, 'firm', 'week_end')
    book = unique(balances_rows, 'firm', 'date')
    if weeks.keys() != book.keys() or weeks.keys() != statements.keys():
        raise ValueError('weekly, stated and balance dates differ')
    # Two equal dividends can fall in one week. The SEC replay counts carry rows against the filing instead.
    unique([r for r in actions if r['action'] != 'carry'], *parse_mstr.ACTION_FIELDS)
    for r in stated + actions:
        key = r['firm'], r['week_end']
        if key not in weeks or date.fromisoformat(r['filed']) > today or date.fromisoformat(key[1]) > today:
            raise ValueError(f'{key}: missing period or future disclosure')
        if 'action' in r:
            amount, units = number(r['usd']), number(r['units'])
            if r['action'] != 'carry' and min(amount, units, number(r['avg_price'])) <= 0:
                raise ValueError(f'{key}: invalid action magnitude')
        elif r['filed'] < key[1] or number(r['coins']) <= 0:
            raise ValueError(f'{key}: invalid holdings disclosure')
    holds = unique(held, 'firm')
    latest = {f: max(w for firm, w in weeks if firm == f) for f in BUILDERS}
    for (f,), r in holds.items():
        if latest.get(f) != r['last_week'] or date.fromisoformat(r['since']) > today:
            raise ValueError(f'{f}: inconsistent hold marker')
    evidence = {}
    for firm, builder in BUILDERS.items():
        st = [r for r in stated if r['firm'] == firm]
        acts = [r for r in actions if r['firm'] == firm]
        coin_roll, cash_roll = {}, {}
        if firm == 'MSTR':
            for w, rolled, reported, status in parse_mstr.roll(acts, st):
                coin_roll[w] = dict(status=status, difference_btc=str(reported - rolled))
                if status == 'MISMATCH':
                    raise ValueError(f'{firm} {w}: holdings roll failed')
            for w, kind, change, flow, tol, ok in balances.reserve_checks(st, acts):
                cash_roll[w] = dict(basis=kind, difference_usd=str(change - flow),
                                    tolerance_usd=str(tol) if tol is not None else None, passed=ok)
                if ok is False:
                    raise ValueError(f'{firm} {w}: reserve roll failed')
        b, ws, _ = builder(st, acts, prices)
        for row, mark in zip(b, ws, strict=True):
            w = mark['week_end']
            key = firm, w
            for expected, saved in ((row, book[key]), (mark, weeks[key])):
                for field, value in expected.items():
                    if field == 'q_date' and field not in saved:
                        continue  # a table saved before 2027-01-02, when every price shared one date
                    if str(value) != saved[field]:
                        raise ValueError(f'{firm} {w}: {field} differs from rebuilt value {value}')
            d = mark['price_date']
            lag = (date.fromisoformat(w) - date.fromisoformat(d)).days
            if lag > max(MAX_CLOSE_AGE, LONGER.get(w, 0)) or any(d < day <= w for day, ticker in marks if ticker == firm):
                raise ValueError(f'{firm} {w}: stale close on {d}')
            src = statements[key]
            evidence[key] = {
                'holdings': {'basis': 'reported', 'url': src['filing_url'], 'filed': src['filed']},
                'cash': 'derived' if not src['usd_reserve'] else 'reported',
                'unreported_cash': firm == 'MSTR' and not src['usd_cash'],
                'shares': 'estimated' if 'S estimated' in row['source'] else 'derived',
                'capital_sources': ANCHORS[firm], 'method': row['source'],
                'btc_roll': coin_roll.get(w), 'reserve_check': cash_roll.get(w),
                'residual_basis': 'unexplained', 'backing_per_share': 'derived',
                'price_sources': {'coin': 'Uniswap average at 00:00 UTC', 'listed': marks[d, firm].get('source'),
                                  'preferred': marks[mark['q_date'], PREFERRED[firm]].get('source') if mark.get('q_date') else None},
                'price_date': d, 'close_age_days': lag, 'preferred_date': mark.get('q_date') or None,
                'coin': 'BTC' if firm == 'MSTR' else 'ETH',
                'preferred': PREFERRED.get(firm) if mark['q'] else None,
                'preferred_basis': ('issue price' if 'not yet trading' in row['source'] else
                                    'market close' if mark['q'] else
                                    'no price within 7 days' if firm in PREFERRED and w > FIRST_BMNP_WEEK else 'not applicable'),
            }
    coverage = {}
    for f, w in latest.items():
        age = (today - date.fromisoformat(w)).days
        status = ('held' if (f,) in holds else 'irregular disclosures' if f == 'SBET' else
                  'stale' if age > WEEKLY_WARNING_DAYS else 'within weekly window')
        coverage[f] = dict(period=w, filed=statements[f, w]['filed'], age_days=age, status=status)
    return evidence, coverage


def backing(state, p, s):
    """Dollar claims and shares, calculated without engine.net, state_net or apply."""
    value = number(state['C']) * p + number(state['R'])
    shares = number(state['basic']) + number(state['awards'])
    for face, strike in state['converts']:
        if s <= number(strike):
            value -= number(face)
        else:
            shares += number(face) / number(strike)
    for ticker, face in state['prefs'].items():
        strike = state['conv'].get(ticker)
        if strike is None or s <= number(strike):
            value -= number(face)
        else:
            shares += number(face) / number(strike)
    shares += sum(number(n) for n, k in state['options'] if s > number(k))
    if shares <= 0 or value <= 0:
        raise ValueError('Nonpositive shares or backing outside weekly model domain')
    return value, shares


def reconcile(firm, weeks, states, actions, by_week):
    """Compare published levels and sequential deltas with a second dollar-based ledger."""
    previous = None
    for row in weeks:
        w = row['week_end']
        st = states[w]
        p, s = number(row['p']), number(row['s'])
        value, shares = backing(st, p, s)
        level = value / (shares * p)
        if (abs(number(row['n']) - level) > Decimal('5.01e-10') * level
                or abs(number(row['m']) - s * shares / value) > Decimal('0.000000501')):
            raise ValueError(f'{firm} {w}: second calculation of backing differs')
        if previous is not None:
            old = states[previous]
            dollars, count = backing(old, p, number(old['s']))
            repriced = dollars / (count * p)
            dollars, count = backing(old, p, s)
            n = dollars / (count * p)
            deltas = [repriced - prior_level, n - repriced]
            rows = [a for a in actions if previous < a['week_end'] <= w]
            for a in sorted(rows, key=lambda x: x['action'] == 'carry'):
                kind, x, units = a['action'], number(a['usd']), number(a['units'])
                if kind == 'carry':
                    dollars += x + units * p
                elif kind in ('buy_coin', 'sell_coin'):
                    dollars += (units * p - x) * (1 if kind == 'buy_coin' else -1)
                elif kind in ('issue_common', 'buyback_common'):
                    sign = 1 if kind == 'issue_common' else -1
                    dollars += sign * x
                    count += sign * units
                elif kind in ('issue_pref', 'retire_pref'):
                    sign = 1 if kind == 'issue_pref' else -1
                    strike = st['conv'].get(a['ticker'])
                    if strike and s > number(strike):
                        count += sign * units / number(strike)
                        dollars += sign * x
                    else:
                        dollars += sign * (x - units)
                else:
                    raise ValueError(f'Unsupported action {kind}')
                after = dollars / (count * p)
                deltas.append(after - n)
                n = after
            # Award resets are noncash. Only the unexplained basic-share movement raises funds.
            issued = shares - count - (number(st['awards']) - number(old['awards']))
            if firm == 'BMNR' and abs(issued) > Decimal('0.5'):
                after = (dollars + issued * s) / ((count + issued) * p)
                deltas.append(after - n)
                n = after
            deltas.append(level - n)
            for i, (delta, saved) in enumerate(zip(deltas, by_week[firm, w], strict=True), 1):
                # Allow binary arithmetic noise up to one cent in total shareholder dollars.
                if abs(delta - number(saved['dn_exact'])) * p * shares > Decimal('0.01'):
                    raise ValueError(f'{firm} {w}: second calculation of attribution differs at row {i}, expected {delta}, got {saved["dn_exact"]}')
        previous, prior_level = w, level


def verify_attribution(firm, dates, sts, actions, by_week):
    """Replay each interval before publishing. Even offsetting errors can change the memo."""
    for previous, w in zip(dates, dates[1:]):
        prev, cur = sts[previous], sts[w]
        expected, _ = attribute(prev, cur, week_rows(firm, previous, w, prev, cur, actions))
        actual = by_week.get((firm, w), [])
        if len(expected) != len(actual):
            raise ValueError(f'{firm} {w}: attribution expected {len(expected)} rows, found {len(actual)}')
        for i, (step, row) in enumerate(zip(expected, actual), 1):
            for field, value in attribution_record(firm, w, step).items():
                if row.get(field) != value or (field.startswith('dn_') and value and not math.isfinite(float(value))):
                    raise ValueError(f'{firm} {w}: attribution row {i} ({step["action"]}) differs in {field}')


@dataclass
class Audit:
    weekly: list
    attribution: list
    actions: list
    balances: list
    stated: list
    by_week: dict
    states: dict
    evidence: dict
    coverage: dict


def audit(data_dir='data'):
    root = Path(data_dir)
    read = balances.read
    all_w, all_a, all_act, all_bal, all_st = (read(root / f'{name}.csv') for name in
                                              ('weekly', 'attribution', 'actions', 'balances', 'stated'))
    by_week = {}
    for a in all_a:
        by_week.setdefault((a['firm'], a['week_end']), []).append(a)
    intervals = set()
    for firm in BUILDERS:
        dates = sorted(r['week_end'] for r in all_w if r['firm'] == firm)
        balance_dates = sorted(r['date'] for r in all_bal if r['firm'] == firm)
        if not dates or len(set(dates)) != len(dates) or dates != balance_dates:
            raise ValueError(f'{firm}: weekly and balance dates must be unique, nonempty and identical')
        intervals.update((firm, w) for w in dates[1:])
    for firm, w in by_week.keys() - intervals:
        raise ValueError(f'{firm} {w}: attribution outside a reporting interval')
    evidence, coverage = validate(all_w, all_bal, all_st, all_act, read(root / 'prices.csv'),
                                  read(root / 'behind.csv'), datetime.now(UTC).date())
    all_states = {}
    for firm in BUILDERS:
        pick = lambda rows: [r for r in rows if r['firm'] == firm]
        wk = sorted(pick(all_w), key=lambda r: r['week_end'])
        weekly = {r['week_end']: {**r, 'p': float(r['p']), 's': float(r['s'])} for r in wk}
        bal = sorted(pick(all_bal), key=lambda b: b['date'])
        st_rows = sorted(pick(all_st), key=lambda r: r['week_end'])
        sts = states(firm, bal, weekly, st_rows, pick(all_act))
        verify_attribution(firm, list(weekly), sts, pick(all_act), by_week)
        reconcile(firm, wk, sts, pick(all_act), by_week)
        all_states[firm] = sts
    return Audit(all_w, all_a, all_act, all_bal, all_st, by_week, all_states, evidence, coverage)
