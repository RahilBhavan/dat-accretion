"""Step 5 (`python -m dat.build_site`): data/*.csv -> site/data.json for the static page. stdlib only.

Per firm-week: m, q, n, p, s, S, dollars moved, filing links, and each attribution row's value to common
(dn_exact × S × p at this week's S and p, method.md "Attribution") grouped into the page's bar categories.
Observed value to common is recomputed through the engine's states, so the bars can be checked against it.
"""
import operator
import datetime as dt, itertools, json, math, os, sys
from dat.balances import (read, read_behind, bmnr_s_bias, bmnr_flows, BMNR_10Q, BMNR_COUNT_URL, BMNR_A0, BMNR_A1, BMNR_LATER,
                          bmnr_rsu, BMNR_DILUTIVE, SBET_BASIC, staking_sensitivity, reserve_checks)
from dat.engine import states, state_net, CHECK_FROM
from dat.parse_bmnr import excluded_holdings
from dat.filings import action_note, page_name
from dat import daily, playbook, weekly_notes
from dat.observation import issue, validate_metrics

CATEGORIES = ['issue_common', 'buyback_common', 'issue_pref', 'retire_pref', 'coins', 'carry', 'residual']
GROUP = {'est_issuance': 'issue_common', 'buy_coin': 'coins', 'sell_coin': 'coins'}  # attribution action -> bar
# price and itm_flip are in no category: not stacked, tooltip and table only
FIRMS = {'MSTR': {'name': 'Strategy', 'coin': 'BTC', 'unit': 'sats', 'pref': 'STRC', 'side': 'below'},
         'BMNR': {'name': 'BitMine', 'coin': 'ETH', 'unit': 'ETH', 'pref': 'BMNP', 'side': 'above'},
         'SBET': {'name': 'SharpLink', 'coin': 'ETH', 'unit': 'ETH', 'pref': None, 'side': None}}
ADDS = {'MSTR': lambda m, q: m > q, 'BMNR': lambda m, q: m < q}  # method.md: the rotation's adding side of m = q
LIQ_PREF = 100  # STRC stated amount and BMNP liquidation preference, USD (method.md)
BMNR_R_NOTE = ('BitMine R is its stated "total cash & marketable securities", so it includes marketable securities. '
               'BitMine\'s BTC holdings and equity stakes are excluded, as Strategy\'s definition counts only the coin '
               'reserve and USD assets.')


def listed(xs):
    xs = list(xs)
    return ', '.join(xs[:-1]) + ' and ' + xs[-1] if len(xs) > 1 else xs[0]


_counts = [(BMNR_A0[0], '10-Q'), (BMNR_A1[0], '10-Q')] + [(d, what.split()[0]) for d, _, _, what in BMNR_LATER]
BMNR_COUNTS = listed(f'{listed(d for d, _ in g)} ({form})' for form, g in itertools.groupby(_counts, lambda c: c[1]))  # filed share counts
# The BitMine S bias, worded once for the page notes and the memo (dat.balances.bmnr_s_bias gives an upper bound).
S_BIAS = 'an upward bias of up to {bias} of S by {week}'


def s_bias_text(bias, week):
    return S_BIAS.format(bias=f'{bias:.2%}', week=week)


NOTES = [  # (group, text): estimate = an estimated figure; coverage = what is in or out; convention = a stated rule
    ('estimate', f'BitMine’s diluted share count is estimated between filings. It is anchored to the filed share counts for {BMNR_COUNTS} '
    'and rolled by disclosed buybacks. Unreported issuance each week is estimated as '
    'the week\'s unexplained change in cash and marketable securities divided by that week\'s BMNR close, scaled to land on the next filed count; the bars show '
    f'it hatched as estimated issuance. ETH counted as bought includes staking, which gives the share count estimate {{s_bias}}; the '
    f'{BMNR_LATER[-1][0]} count reset it, and it builds again with each later week.'),
    ('estimate', 'BitMine releases give ETH bought in coins only. The USD of each BitMine ETH purchase is estimated as units × that '
    'week\'s ETH close. Coin trades are neutral on day one, so the estimate does not move the bars. The releases do '
    'not separate staking rewards from purchases.'),
    ('coverage', 'Strategy R is taken as stated in each 8-K. The roll-forward check on R runs from 2026-08-02; before that date R '
    'is unchecked and any unexplained change lands in the residual. Before 2026-08-23 R is the USD Reserve alone '
    '(USD Cash was established that week, funded by that week\'s MSTR sale proceeds). The 2026-06-30 quarter-end row carries R from the prior 8-K; the 2026-09-30 quarter-end row rolls R from the 9/27 8-K by filed cash flows.'),
    ('coverage', 'Residuals are report-only for Strategy weeks before 2026-08-02 and for every BitMine week. The residual test '
    '(under 5% of the week\'s change, or within R rounding) applies from 2026-08-02 only to Strategy periods with a reserve check. September 30 is report only.'),
    ('convention', 'STRE is in EUR; it converts at 1.147 USD per EUR, the rate implied by Strategy\'s API. The Friday 12:30 PM New '
    'York fixing Strategy uses is not published.'),
    ('convention', 'Break-even prices use a $100 stated amount for STRC and a $100 liquidation preference for BMNP. After BitMine\'s '
    'first follow-on BMNP sale the BMNP preference floats to max($100, last sale price, 10-day average).'),
    ('coverage', 'Strategy\'s and BitMine\'s first week, 2026-05-31, is the anchor: it has no attribution, since the change in n '
    'needs a prior week. It is not in the bars.'),
    ('coverage', 'BitMine weeks before BMNP was issued (2026-05-31 and 2026-06-07) have no q, so they are not on the map. The June 14 row uses the $80 issue price and is excluded from market comparisons.'),
]


def sbet_notes(stated):
    """stated: SharpLink's stated.csv rows, in date order."""
    dates = [r['week_end'] for r in stated]
    return [
        ('coverage', f'SharpLink states ETH holdings in its filings only on {listed(dates)}, and its last 8-K was filed '
        f'{max(r["filed"] for r in stated)}. Its '
        'marks and bars are per filed date, not per week; nothing is carried forward between them. Its first filed '
        f'date, {dates[0]}, is its anchor.'),
        ('convention', 'SharpLink has no preferred, so it has no q and no rotation line. Its marks sit at q = 1 on the map, where the '
        'line m = q is m = 1: the break-even for issuing or buying back common.'),
        ('estimate', 'SharpLink counts native ETH plus LsETH, weETH and, from Q3, wstETH at their reported ETH '
        'equivalents. These amounts assume redemption and do not measure immediate liquidity. The stated ETH change not explained by stated purchases is booked as carry, labeled inferred '
        'staking and LST accrual. BitMine has no such row, because its "acquired" figure already includes staking.'),
        ('coverage', 'SharpLink R is balance-sheet cash, stated only at quarter ends '
        f'({listed(r["week_end"] for r in stated if r["usd_reserve"])} in this period). Other dates roll '
        'it by filed cash flows, so operating costs and staking revenue are not in it. SharpLink S uses the 10-Q counts '
        f'for {listed(sorted(d for d, *_ in SBET_BASIC))}, rolled by filed issuance and buybacks. SharpLink residuals are '
        'report only.'),
        ('coverage', 'SharpLink\'s residuals are changes that no filing ties to an action. On 2026-06-30: 49,265 performance RSUs '
        'entering S. On 2026-08-03: the July RSU and performance RSU grants and award shares entering S. On 2026-09-30: cash '
        '$8.3 million lower than the filed flows give, less the effect of a lower award count in the Q3 10-Q.'),
    ]


def counts(weekly):
    """{firm: (weeks on the adding side, weeks with m and q, first week, last week)} from weekly.csv rows.
    SBET (no preferred): (filed dates with m below 1, filed dates, first, last)."""
    out = {}
    for firm in ('MSTR', 'BMNR'):
        ws = sorted((r for r in weekly if r['firm'] == firm and r['m'] and r['q'] and not issue(r)), key=lambda r: r['week_end'])
        out[firm] = (sum(ADDS[firm](float(r['m']), float(r['q'])) for r in ws), len(ws), ws[0]['week_end'], ws[-1]['week_end'])
    ws = sorted((r for r in weekly if r['firm'] == 'SBET' and r['m']), key=lambda r: r['week_end'])
    out['SBET'] = (sum(float(r['m']) < 1 for r in ws), len(ws), ws[0]['week_end'], ws[-1]['week_end'])
    for label, compare in [('below', operator.lt), ('equal', operator.eq), ('above', operator.gt)]:
        out[label] = {firm: sum(compare(float(r['q']), float(r['m'])) for r in weekly
                                if r['firm'] == firm and r['q'] and not issue(r)) for firm in ('MSTR', 'BMNR')}
    return out


def title(headline):
    """Page h1 and memo title: each rotation's break-even at the latest week, figures only (framing.md form)."""
    h = {x['firm']: x for x in headline}
    a, b = h['MSTR'], h['BMNR']
    when = (f"week ending {a['week_end']}" if a['week_end'] == b['week_end']
            else f"weeks ending {a['week_end']} and {b['week_end']}")
    return (f"At net mNAV {a['m']:.3f}, Strategy's STRC rotation adds net sats per share while STRC trades below "
            f"${a['break_even']:.2f}; at {b['m']:.3f}, BitMine's BMNP rotation adds net ETH per share while BMNP trades "
            f"above ${b['break_even']:.2f} ({when})")


def counts_sentence(c, rule=True):
    """The weekly counts, stated the same way for both preferreds: weeks the close was below break-even ($100 × m).
    rule=False (the memo, M12) leaves out the rotation rule, which its table and second paragraph give."""
    (a, n, _, _), (b, k, _, _), (x, y, _, _) = c['MSTR'], c['BMNR'], c['SBET']
    return (f"STRC closed below its break-even in {a} of {n} filed weeks that have a price, and BMNP in "
            f"{c['below']['BMNR']} of {k}. "
            + ("Strategy's rotation adds while STRC is below break-even; BitMine's adds while BMNP is above it. " if rule else '')
            + f"SharpLink's m was below 1 on {x} of {y} filed dates.")


# The worked example on the page: Strategy's 7/26 STRC retirement (method.md test anchor 1, as filed: $25.0M).
EXAMPLE = ('MSTR', '2026-07-26', 'retire_pref', 'STRC')


def example(actions, attribution, balances):
    """One action, step by step, from the data rows. Raises if the row is missing, so the page never invents it."""
    firm, week, action, ticker = EXAMPLE
    key = lambda r: (r['firm'], r['week_end'], r['action'], r['ticker']) == EXAMPLE
    act = [r for r in actions if key(r)]
    att = [r for r in attribution if key(r)]
    bal = [r for r in balances if r['firm'] == firm and r['date'] == week]
    if len(act) != 1 or len(att) != 1 or len(bal) != 1:
        raise ValueError(f'worked example {EXAMPLE}: expected one actions, attribution and balances row')
    act, att, bal = act[0], att[0], bal[0]
    usd, notional = float(act['usd']), float(act['units'])
    dn = float(att['dn_exact'])
    return {'week_end': week, 'filing_url': act['filing_url'], 'usd': usd, 'notional': notional,
            'q': round(usd / notional, 4), 'avg_price': round(float(act['avg_price']), 2),
            'adds_usd': round(notional - usd), 'sats_per_share': round(dn * 1e8, 2), 'shares': int(float(bal['shares_diluted']))}


def behind(data_dir='data'):
    """Firms held at their last good week by dat.refresh, for the page and the memo."""
    return [{'firm': r['firm'], 'name': FIRMS[r['firm']]['name'], 'last_week': r['last_week'], 'since': r['since'],
             'url': r['filing_url'] or None} for r in read_behind(data_dir)]


def behind_sentence(b):
    return f"{b['name']} is shown as of {b['last_week']}: a later filing is not yet included."


def week_items(acts, attr, n, value_scale=None):
    """One firm-week's filed rows for the page's itemised list, in attribution order: what the filing says (usd, units,
    average price) from actions.csv, and the effect from attribution.csv in basis points of that week's n.
    Attribution writes one row per actions.csv row, in order (method.md), so rows pair up by action and ticker."""
    left = {}
    for a in acts:
        left.setdefault((a['action'], a['ticker']), []).append(a)
    out = []
    for r in attr:
        rows = left.get((r['action'], r['ticker']))
        if not rows:
            if r['filing_url']:
                raise ValueError(f"{r['firm']} {r['week_end']}: attribution row {r['action']} {r['ticker']} has no actions.csv row")
            continue  # price, itm_flip, est_issuance and residual are not filed rows
        a = rows.pop(0)
        if abs(float(a['usd']) - float(r['usd'])) > 1:
            raise ValueError(f"{r['firm']} {r['week_end']}: {r['action']} usd {a['usd']} differs from attribution {r['usd']}")
        # Same value to common as the bars, normalized before rounding to basis points.
        rate = fnum(r.get('dn_per_dollar'))
        note = action_note(a)
        basis = ('inferred' if a['ticker'] == 'STAKE' else 'estimated' if 'estimated' in note
                 else 'derived' if a['ticker'] == 'DIV' or '×' in note else 'filing-based')
        out.append({'filed': a.get('filed'), 'basis': basis, 'per100': rate * value_scale * 100 if rate is not None and value_scale is not None else None,
                    'action': r['action'], 'ticker': r['ticker'], 'usd': float(a['usd']), 'units': float(a['units']),
                    'price': fnum(a['avg_price']), 'm': fnum(r['m']), 'q': fnum(r['q']),
                    'bp': round(float(r['dn_exact']) / n * 1e4, 4), 'url': a['filing_url'], 'note': note or None})
    if any(left.values()):
        raise ValueError(f'actions.csv rows without attribution: {[k for k, v in left.items() if v]}')
    return out


def fnum(x):
    return None if x in ('', None) else float(x)


def cents(x):
    return None if x is None else round(x, 2)


def excluded_sentence(x):
    names = [f"a ${usd / 1e6:,.0f} million stake in {name}" for name, usd in x['stakes']]
    items = ([f"{x['btc']:,} BTC"] if x['btc'] else []) + names
    return f"BitMine's {x['week_end']} release lists {listed(items)}; these are excluded."


def release_text(url, online):
    """The release from edgar's cache; fetched from EDGAR only when online and not cached."""
    from dat import edgar
    return edgar.fetch(url) if online or os.path.exists(edgar.cache_path(url)) else None


def bmnr_r_note(url, online):
    """The BitMine R caveat, plus the excluded BTC and stakes from the latest release when its holdings sentence
    parses; otherwise the sentence is left out with a warning (never fails the build)."""
    try:
        html = release_text(url, online)
        x = excluded_holdings(html) if html else None
    except Exception as e:  # network or parse trouble must not block the page
        html, x = None, None
        print(f'warning: BitMine release {url}: {e}', file=sys.stderr)
    if not x:
        print(f'warning: excluded BitMine holdings not found in {url}; note omits them', file=sys.stderr)
        return {'group': 'coverage', 'text': BMNR_R_NOTE, 'url': None}
    return {'group': 'coverage', 'text': BMNR_R_NOTE + ' ' + excluded_sentence(x), 'url': url}


def sentence(h):
    f = FIRMS[h['firm']]
    if h['firm'] == 'SBET':
        return (f"At a net mNAV of {h['m']:.3f} (filed date {h['week_end']}), SharpLink has no preferred, so no rotation "
                "line applies: issuing common adds net ETH per share while m is above 1 and buying back common adds "
                "while m is below 1.")
    return (f"At a net mNAV of {h['m']:.3f} (week ending {h['week_end']}), {f['name']}'s {f['pref']} rotation adds "
            f"net {f['unit']} per share while {f['pref']} trades {f['side']} ${h['break_even']:.2f}.")


def close_sentence(h):
    if h['firm'] == 'SBET':
        return (f"SBET closed at ${h['s']:.2f} on {h['price_date']}. SharpLink's filings state ETH holdings only on "
                f"{', '.join(h['dates'])}.")
    if h['pref_close'] is None:
        return f"{h['pref']} has no free price for {h['week_end']}."
    return f"{h['pref']} closed at ${h['pref_close']:.2f} on {h['pref_date']}."


# ---- BitMine gross ETH per 1,000 basic shares: weekly on the estimated count, the filed 10-Q counts as the check ----
BMNR_EDGAR = 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=1829311&type=8-K'


def bmnr_awards(close, week):
    """Awards and warrants in BitMine S at a BMNR close (dat.balances in-the-money rule): S minus these is basic."""
    return bmnr_rsu(week) + sum(n for n, k in BMNR_DILUTIVE if close > k)


def eth_per_share(data_dir='data'):
    """BitMine's gross ETH held per 1,000 basic shares each stated week, on dat-accretion's estimated share count.
    Basic = balances.csv S minus awards in the money. Filed checks: the 5/31 10-Q balance sheet count (same date as
    the 5/31 holdings) and each count that falls between two holdings dates (a range): the 7/09 10-Q cover, then the 10-K's
    8/31 balance sheet and 11/04 cover (BMNR_LATER). Error: each count rebuilt from the one before it by the unscaled
    issuance estimate, against the filed count (method.md "BitMine S")."""
    from dat.prices import load, close_on_or_before
    path = lambda f: os.path.join(data_dir, f)
    stated = sorted((r for r in read(path('stated.csv')) if r['firm'] == 'BMNR'), key=lambda r: r['week_end'])
    actions = [r for r in read(path('actions.csv')) if r['firm'] == 'BMNR']
    bal = {r['date']: r for r in read(path('balances.csv')) if r['firm'] == 'BMNR'}
    wk = {r['week_end']: r for r in read(path('weekly.csv')) if r['firm'] == 'BMNR'}
    weeks = [r['week_end'] for r in stated]
    a1_week = min(w for w in weeks if w >= BMNR_A1[0])
    rows = []
    for st in stated:
        w = st['week_end']
        b = bal[w]
        if int(b['coins']) != int(st['coins']):
            raise ValueError(f'BMNR {w}: balances.csv coins {b["coins"]} differ from stated {st["coins"]}')
        basic = int(b['shares_diluted']) - bmnr_awards(float(wk[w]['s']), w)
        rows.append({'week_end': w, 'eth': int(st['coins']), 'basic': basic, 'per_1000': round(1000 * int(st['coins']) / basic, 4),
                     'estimated': 'anchored' not in b['source'], 'filing_url': st['filing_url']})
    by = {r['week_end']: r for r in rows}
    counted = [c for c in BMNR_LATER if c[2] in weeks]  # a cover count whose week has no release yet waits, as in bmnr_segments
    # The 7/09 cover count sits between two stated weeks: the range spans ETH held on either side of it.
    before = max(w for w in weeks if w <= BMNR_A1[0])
    a0, lo, hi = by[BMNR_A0[0]], by[before], by[a1_week]
    filed = [{'date': BMNR_A0[0], 'shares': BMNR_A0[1], 'what': '10-Q balance sheet', 'share_url': BMNR_10Q,
              'eth_weeks': [a0['week_end']], 'eth_urls': [a0['filing_url']], 'per_1000': [round(1000 * a0['eth'] / BMNR_A0[1], 4)]},
             {'date': BMNR_A1[0], 'shares': BMNR_A1[1], 'what': '10-Q cover', 'share_url': BMNR_10Q,
              'eth_weeks': [before, a1_week], 'eth_urls': [lo['filing_url'], hi['filing_url']],
              'per_1000': [round(1000 * lo['eth'] / BMNR_A1[1], 4), round(1000 * hi['eth'] / BMNR_A1[1], 4)]}]
    for d, n, wk, what in counted:  # each later count sits between two stated weeks (the first is one day after its week)
        i = weeks.index(wk)
        pair = [weeks[i - 1], wk] if wk >= d else weeks[i:i + 2]  # the next week's release may not be out yet
        filed.append({'date': d, 'shares': n, 'what': what, 'share_url': BMNR_COUNT_URL[d], 'eth_weeks': pair,
                      'eth_urls': [by[x]['filing_url'] for x in pair], 'per_1000': [round(1000 * by[x]['eth'] / n, 4) for x in pair]})
    # Out of sample: the same estimate, unscaled, from the 5/31 count to the week holding 7/09.
    flows, prices = bmnr_flows(stated, actions), load(path('prices.csv'))
    between = [w for w in weeks if BMNR_A0[0] < w <= a1_week]
    issued = math.fsum(max(float(flows[w][2]), 0) / close_on_or_before(prices, 'BMNR', w)[1] for w in between)
    bought = math.fsum(float(a['units']) for a in actions if a['action'] == 'buyback_common' and a['week_end'] in between)
    unscaled = BMNR_A0[1] + issued - bought
    err = unscaled - BMNR_A1[1]
    bias, bias_week = bmnr_s_bias(data_dir)
    check = {'from': BMNR_A0[0], 'to': BMNR_A1[0], 'estimate': round(unscaled), 'filed': BMNR_A1[1],
             'error': round(err), 'error_pct': round(100 * err / BMNR_A1[1], 3)}
    # Out of sample again: from each filed count, the unscaled estimate to the next filed count (BMNR_LATER).
    later, prev_w, prev_n, prev_date = [], a1_week, BMNR_A1[1], BMNR_A1[0]
    for d, n, wk, what in counted:
        seg = [w for w in weeks if prev_w < w <= wk]
        est = math.fsum(max(float(flows[w][2]), 0) / close_on_or_before(prices, 'BMNR', w)[1] for w in seg)
        bt = math.fsum(float(a['units']) for a in actions if a['action'] == 'buyback_common' and a['week_end'] in seg)
        u = prev_n + est - bt
        later.append({'from': prev_date, 'to': d, 'estimate': round(u), 'filed': n, 'error': round(u - n),
                      'error_pct': round(100 * (u - n) / n, 3), 'what': what})
        prev_w, prev_n, prev_date = wk, n, d
    check['later'] = later
    return {'weeks': rows, 'filed': filed, 'edgar_url': BMNR_EDGAR, 'check': check,
            'note': eth_note(check, s_bias_text(bias, bias_week)), 'bias_pct': round(100 * bias, 2), 'bias_week': bias_week}


def eth_note(c, s_bias):
    """The panel's printed caveat: how the share count is estimated, its error against a filed count, its bias."""
    side = 'under' if c['error'] < 0 else 'over'
    later = ' '.join(f"From the {x['from']} count to the {x['to']} {x['what']} the unscaled estimate gives {x['estimate']:,} "
                     f"against {x['filed']:,} filed, {abs(x['error']):,} ({abs(x['error_pct']):.2f}%) "
                     f"{'under' if x['error'] < 0 else 'over'}." for x in c['later'])
    return (f"BitMine's weekly releases state ETH held but no share count, so the dashed line divides by an estimated "
            f"basic share count: the 10-Q count for {c['from']}, plus the week's unexplained change in cash divided by "
            f"the BMNR close, minus disclosed buybacks. Up to each filed count the estimate is scaled to land on it, "
            f"so the line meets the filed figures there by construction. Check: unscaled, the estimate gives "
            f"{c['estimate']:,} shares for {c['to']} against {c['filed']:,} filed, {abs(c['error']):,} "
            f"({abs(c['error_pct']):.2f}%) {side}. {later} ETH counted as bought includes staking, which gives the "
            f"estimate {s_bias}, so the line after the last filed count reads low by up to about as much. Gross: ETH held "
            f"only; the page's net coins per share (n) also counts cash and BMNP.")



def load_check(path):
    """check.json, or {'status': 'not yet run'} when absent, empty or not a JSON object (warning on stderr)."""
    if not os.path.exists(path):
        return {'status': 'not yet run'}
    try:
        with open(path) as f:
            d = json.load(f)
        if isinstance(d, dict):
            return d
    except ValueError:
        pass
    print(f'warning: {path} is empty or invalid; check shown as not yet run', file=sys.stderr)
    return {'status': 'not yet run'}


def filing_pages(urls, site_dir='site'):
    """{SEC URL: relative path of its restyled copy}, for the copies dat.filings has written (the rest link to sec.gov)."""
    return {u: 'filings/' + page_name(u) for u in sorted(urls)
            if u and os.path.exists(os.path.join(site_dir, 'filings', page_name(u)))}


def build(data_dir='data', online=False, site_dir='site', live_prices=False):
    path = lambda f: os.path.join(data_dir, f)
    from dat import weekly_audit
    audit = weekly_audit.audit(data_dir)
    all_w, all_a, all_act, all_bal, all_st = (read(path(f)) for f in
                                              ('weekly.csv', 'attribution.csv', 'actions.csv', 'balances.csv', 'stated.csv'))
    from dat.observation import validate_snapshot
    price_rows = read(path('prices.csv'))
    shared = validate_snapshot(all_w, all_st, price_rows)
    sensitivity = staking_sensitivity(data_dir)
    weeks, headline, reconciliations = [], [], []
    quotes = daily.closes(path('prices.csv'), live_prices)
    repriced, daily_status = {}, {}
    held = behind(data_dir)
    now = dt.datetime.now(dt.timezone.utc)
    for firm in ('MSTR', 'BMNR', 'SBET'):
        pick = lambda rows: [r for r in rows if r['firm'] == firm]
        wk = sorted(pick(all_w), key=lambda r: r['week_end'])
        weekly = {r['week_end']: {**r, 'p': float(r['p']), 's': float(r['s'])} for r in wk}
        bal = sorted(pick(all_bal), key=lambda b: b['date'])
        st_rows = sorted(pick(all_st), key=lambda r: r['week_end'])
        sts = states(firm, bal, weekly, st_rows, pick(all_act))
        if firm == 'MSTR':
            dated = weekly_notes.strategy(sts, pick(all_act))
        elif firm == 'BMNR':
            dated = weekly_notes.bitmine(pick(all_act))
        else:
            dated = weekly_notes.sharplink(sts, pick(all_act))
        tested = {x[0] for x in reserve_checks(st_rows, pick(all_act), CHECK_FROM[firm])
                  if x[4] is not None} if firm in CHECK_FROM else set()
        primary = {r['week_end']: r['filing_url'] for r in st_rows}
        prev = None
        for r in wk:
            w = r['week_end']
            cur = state_net(sts[w])
            validate_metrics(r, cur)
            S, p = cur['S'], float(r['p'])
            acts = [a for a in pick(all_act) if a['week_end'] == w and a['action'] != 'carry']
            attr = [a for a in pick(all_a) if a['week_end'] == w]
            urls = [primary[w]] + sorted({u['filing_url'] for u in acts + attr if u['filing_url']} - {primary[w]})
            row = {'firm': firm, 'week_end': w, 'price_date': r['price_date'], 'q_date': r['q_date'] or None, 'm': fnum(r['m']), 'q': fnum(r['q']),
                   'n': fnum(r['n']), 'p': p, 's': float(r['s']), 'S': round(S),
                   'dollars_moved': cents(math.fsum(abs(float(a['usd'])) for a in acts)), 'filing_urls': urls,
                   'value': None, 'est_issuance': None, 'price': None, 'itm_flip': None, 'actions_value': None,
                   'observed': None, 'items': []}
            if attr:  # the anchor week has none
                usd = lambda a: float(a['dn_exact']) * S * p
                val = {c: math.fsum(usd(a) for a in attr if GROUP.get(a['action'], a['action']) == c) for c in CATEGORIES}
                row.update(value={c: cents(v) for c, v in val.items()},
                           est_issuance=cents(math.fsum(usd(a) for a in attr if a['action'] == 'est_issuance')),
                           price=cents(math.fsum(usd(a) for a in attr if a['action'] == 'price')),
                           itm_flip=cents(math.fsum(usd(a) for a in attr if a['action'] == 'itm_flip')),
                           actions_value=cents(math.fsum(v for c, v in val.items() if c != 'residual')),
                           observed=cents((cur['n'] - prev['n']) * S * p),
                           items=week_items([a for a in pick(all_act) if a['week_end'] == w], attr, cur['n'], S * p))
                row['filed_effect'] = cents(row['actions_value'] - row['value']['carry'] - row['est_issuance'])
            row['evidence'] = audit.evidence[firm, w]
            if w in dated:
                row['evidence']['reconciliation'] = dated[w]
                reconciliations.append({k: dated[w][k] for k in ('group', 'text', 'url')})
            row.update(control='5% or rounding' if w in tested and w >= CHECK_FROM[firm] else 'report only',
                       preferred_source='issue' if issue(r) else 'close' if r['q'] else None,
                       filed=next(x['filed'] for x in st_rows if x['week_end']==w))
            if firm == 'BMNR':
                row['refit_m'] = row['m'] * (1 - sensitivity[w])
            weeks.append(row)
            prev = cur
        last = wk[-1]
        if FIRMS[firm]['pref'] and not any(b['firm'] == firm for b in held):
            day = last['week_end']
            daily_status[firm] = daily.coverage(quotes, firm, FIRMS[firm], day, now.date() - dt.timedelta(days=1))
            repriced[firm] = daily.reprice(quotes, firm, FIRMS[firm], day, sts[day])
        if firm == 'SBET':
            h = {'firm': firm, 'name': FIRMS[firm]['name'], 'pref': None, 'week_end': last['week_end'],
                 'price_date': last['price_date'], 'm': float(last['m']), 'break_even': None, 'q': None,
                 'pref_close': None, 's': round(float(last['s']), 2), 'dates': [r['week_end'] for r in wk]}
            headline.append({**h, 'sentence': sentence(h), 'close_sentence': close_sentence(h)})
            continue
        m, q = float(last['m']), fnum(last['q'])
        # With no price for this week, show the latest one under its own date. It never enters q or the adding-side counts.
        pref_day, pref_close = max(((r['date'], float(r['close'])) for r in price_rows if r['ticker'] == FIRMS[firm]['pref']
                                    and r['date'] <= last['week_end']), default=(None, None))
        h = {'firm': firm, 'name': FIRMS[firm]['name'], 'pref': FIRMS[firm]['pref'], 'week_end': last['week_end'],
             'price_date': last['price_date'], 'm': m, 'break_even': round(LIQ_PREF * m, 2), 'q': q,
             'pref_close': cents(pref_close), 'pref_date': pref_day}
        headline.append({**h, 'sentence': sentence(h), 'close_sentence': close_sentence(h)})
    bmnr_url = max((r for r in all_st if r['firm'] == 'BMNR'), key=lambda r: r['week_end'])['filing_url']
    bias, bias_week = bmnr_s_bias(data_dir)
    notes = [{'group': g, 'text': n.replace('{s_bias}', s_bias_text(bias, bias_week)), 'url': None}
             for g, n in NOTES]
    notes.insert(1, bmnr_r_note(bmnr_url, online))
    notes.extend(reconciliations)
    sbet = sorted((r for r in all_st if r['firm'] == 'SBET'), key=lambda r: r['week_end'])
    notes += [{'group': g, 'text': n, 'url': None} for g, n in sbet_notes(sbet)]
    totals = {}
    for firm in FIRMS:  # actions = filed actions only: carry and estimated issuance are listed apart (method.md)
        ws = [w for w in weeks if w['firm'] == firm]
        att = [w for w in ws if w['value'] is not None]
        x = {k: math.fsum(f(w) for w in att) for k, f in (
            ('carry', lambda w: w['value']['carry']), ('est_issuance', lambda w: w['est_issuance']),
            ('residual', lambda w: w['value']['residual']), ('observed', lambda w: w['observed']),
            ('price', lambda w: w['price']), ('itm_flip', lambda w: w['itm_flip']))}
        x['actions'] = math.fsum(w['actions_value'] for w in att) - x['carry'] - x['est_issuance']
        # A holdings-only date after the cutoff may still lack an independent reserve check.
        start = CHECK_FROM.get(firm)
        x['residual_since'] = math.fsum(w['value']['residual'] for w in att if start and w['week_end'] >= start)
        x['residual_checked'] = math.fsum(w['value']['residual'] for w in att if w['control'] == '5% or rounding')
        totals[firm] = {**{k: cents(v) for k, v in x.items()}, 'since': ws[0]['week_end'], 'checked_from': start}
    notes.append(dict(group='coverage', url=None, text='Historical figures use later filings to reconstruct earlier '
                      'balances and share counts. They can differ from what was known on each date.'))
    for firm, info in audit.coverage.items():
        if info['status'] == 'stale':
            notes.append(dict(group='coverage', url=None, text=f"{firm} holdings are {info['age_days']} days old "
                              f"at build time. The last period ended {info['period']}."))
    check = load_check(path('check.json'))
    if check.get('status') == 'pass':
        from dat.receipt import verify
        try:
            verify(check, data_dir)
        except (ValueError, KeyError, TypeError) as exc:
            check = {'status': 'unverified', 'reason': str(exc)}
    return {'coverage': audit.coverage, 'history_basis': 'Retrospective reconstruction using later filings',
            'schema_version': 2, 'daily_status': daily_status, 'generated_at': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'title': title(headline),
            'counts': counts_sentence(counts(all_w)), 'example': example(all_act, all_a, all_bal),
            'shared_dates': [{'holdings': w, 'prices': d} for w, d in shared],
            'categories': CATEGORIES, 'headline': headline, 'weeks': weeks, 'totals': totals, 'notes': notes, 'check': check,
            'pages': filing_pages({u for w in weeks for u in w['filing_urls']} | {r['filing_url'] for r in all_act}, site_dir),
            'eth_per_share': eth_per_share(data_dir), 'behind': held, 'daily': repriced}


def main(data_dir='data', out='site/data.json'):
    d = build(data_dir, online=True, live_prices=os.getenv('DAT_DAILY_CLOSES') == '1')
    with open(out, 'w') as f:
        json.dump(d, f, indent=1, sort_keys=True)
        f.write('\n')
    from dat.research import export
    export(data_dir, os.path.dirname(out), d)
    playbook.main(data_dir, os.path.join(os.path.dirname(out), 'playbook.json'))
    for h in d['headline']:
        print(h['sentence'])
        print(h['close_sentence'])
    print(f"{out}: {len(d['weeks'])} firm-weeks, check: {d['check'].get('status', 'present')}")
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
