"""Strategy's net definition: net coins N, per share n, mNAV, amplification. stdlib only.

Source: glossary in the 2026-08-24 FWP,
https://www.sec.gov/Archives/edgar/data/1050446/000119312526363557/d431748dfwp.htm
In-the-money (s > conversion price) converts and prefs leave D/F and add their shares to S.
Other debt (the secured term loan) is not deducted.

Step 2 (`python -m dat.balances`): per stated 8-K week, C and R as stated, D and S from Q3 10-Q anchors and F from Q2 10-Q
anchors, rolled by actions.csv -> data/balances.csv and data/weekly.csv; prints the R check (method.md).
"""
import csv, os, sys
from decimal import Decimal


def net(coins, usd_assets, converts, prefs, basic_shares, awards, p, s):
    """converts: list of (face_usd, conv_price). prefs: list of (notional_usd, conv_price_or_None, shares_if_converted_or_0).
    Returns dict: D, F, S, N (net coins), n (net coins per share), net_sats_per_share (n*1e8),
    net_reserve_usd (N*p), amplification (coins*p / (N*p)), mnav (s / (N*p/S))."""
    D, F, S = 0.0, 0.0, basic_shares + awards
    for face, cp in converts:
        if s > cp:
            S += face / cp
        else:
            D += face
    for notional, cp, shares in prefs:
        if cp is not None and s > cp:
            S += shares
        else:
            F += notional
    N = coins + (usd_assets - D - F) / p
    n = N / S
    return {'D': D, 'F': F, 'S': S, 'N': N, 'n': n, 'net_sats_per_share': n * 1e8,
            'net_reserve_usd': N * p, 'amplification': coins / N, 'mnav': s / (N * p / S)}


# ---- Step 2: weekly state for Strategy (MSTR) -> data/balances.csv, data/weekly.csv ----
Q3_10Q = 'https://www.sec.gov/Archives/edgar/data/1050446/000105044626000060/mstr-20260930.htm'  # filed 2026-11-02; reanchored from Q2 on 2026-11-15
Q3_PERIOD = '2026-09-30'  # period of the Q3 10-Q the Strategy anchors (class A cover, awards, converts, preferred check) come from
# converts (face, conv price), outstanding principal at 9/30 (Q3 10-Q, unchanged from Q2)
CONVERTS = [
    (1_010.0e6, 183.19),  # 2028
    (1_500.0e6, 672.40),  # 2029
    (800.0e6, 149.77),  # 2030A
    (2_000.0e6, 433.43),  # 2030B
    (603.659e6, 232.72),  # 2031
    (800.0e6, 204.33),  # 2032
]
EURUSD = 1.147  # STRE: API-implied rate; Friday 12:30 NY fixing unpublished
PREF_ANCHOR_DATE = '2026-06-30'  # Q2 10-Q notional per preferred, USD. The Q3 10-Q (9/30) gives the same STRF, STRK, STRD and
# STRE; STRC differs only by repurchases executed but unsettled at 9/30 (see Q3_STRC), so these anchors are kept (decisions.md).
PREF_ANCHOR = {'STRF': 1_283_969_000, 'STRC': 104_894_705 * 100, 'STRK': 1_402_074_000,
               'STRD': 1_402_422_000, 'STRE': 775_000_000 * EURUSD}
STRK_CONV = 1000.0  # STRK: $100 liquidation preference converts to 0.1 MSTR share
# Class A as of 2026-10-25 (Q3 10-Q cover); the week ending 10/25's ATM sales are taken as included.
CLASS_A, CLASS_A_WEEK = 402_714_357, '2026-10-25'
CLASS_B = 19_640_250  # Q3 10-Q cover (10/25) and balance sheet, constant
AWARDS = 3_872_240  # options 3,123,865 + RSU 633,296 + PSU 115,079, 10-Q 9/30, constant
CHECK_FROM = '2026-08-02'
# Q3 10-Q, 9/30: STRC shares issued 90,964,532 (settled basis) and $36.8M payable for STRC repurchased but not yet settled.
Q3_STRC = (90_964_532 * 100, 36_800_000)
STRC_CHECK = ('2026-09-20', 9_316_191_300)  # 93,161,913 sh x $100 (Step 0)
BAL_FIELDS = ['firm', 'date', 'coins', 'usd_reserve', 'debt', 'pref_notional', 'shares_diluted', 'source']
WEEK_FIELDS = ['firm', 'week_end', 'price_date', 'p', 's', 'q', 'm', 'n']
SIGN = {'issue_common': 1, 'issue_pref': 1, 'sell_coin': 1, 'buy_coin': -1, 'retire_pref': -1,
        'buyback_common': -1, 'carry': 1}


def rolled(anchor, anchor_week, deltas, week):
    """Level at week from anchor at anchor_week; deltas [(week_end, change)]. Changes dated after the
    anchor and on or before week are added; changes after week up to the anchor are backed out."""
    return (anchor + sum(v for w, v in deltas if anchor_week < w <= week)
            - sum(v for w, v in deltas if week < w <= anchor_week))


def pref_notional(actions, week):
    """{ticker: notional USD at week}, anchored at the 6/30 10-Q, rolled by issue_pref/retire_pref units."""
    return {t: rolled(a, PREF_ANCHOR_DATE, [(r['week_end'], SIGN[r['action']] * float(r['units'])) for r in actions
                                           if r['ticker'] == t and r['action'] in ('issue_pref', 'retire_pref')], week)
            for t, a in PREF_ANCHOR.items()}


def class_a(actions, week):
    return rolled(CLASS_A, CLASS_A_WEEK, [(r['week_end'], SIGN[r['action']] * float(r['units'])) for r in actions
                                          if r['action'] in ('issue_common', 'buyback_common')], week)


def dec(x):
    return Decimal(x) if x else Decimal(0)


def reserve_checks(stated, actions, check_from=CHECK_FROM):
    """-> [(week, kind, dR, flow, tol, ok)] per stated week after the first with a stated USD Reserve.
    kind 'R': reserve+cash change vs actions.csv cash flows (both weeks disclose USD Cash).
    kind 'reserve': USD Reserve change vs itemized reserve_in - reserve_out (either week lacks USD Cash).
    Before check_from, kind is 'none', flow is the actions.csv cash flow, tol and ok are None.
    tol = half the last-digit unit of each stated figure compared, summed."""
    rows = sorted((s for s in stated if s['usd_reserve']), key=lambda s: s['week_end'])
    out = []
    for prev, cur in zip(rows, rows[1:]):
        week = cur['week_end']
        acts = sum(SIGN[a['action']] * dec(a['usd']) for a in actions if prev['week_end'] < a['week_end'] <= week)
        if prev['usd_cash'] and cur['usd_cash']:
            kind, flow, figs = 'R', acts, ('usd_reserve', 'usd_cash')
        else:
            kind, flow, figs = 'reserve', dec(cur['reserve_in']) - dec(cur['reserve_out']), ('usd_reserve',)
        d = sum(dec(cur[f]) - dec(prev[f]) for f in figs)
        tol = sum(dec(r[f + '_prec']) for r in (prev, cur) for f in figs) / 2
        if week < check_from:
            out.append((week, 'none', dec(cur['usd_reserve']) + dec(cur['usd_cash'])
                        - dec(prev['usd_reserve']) - dec(prev['usd_cash']), acts, None, None))
        else:
            out.append((week, kind, d, flow, tol, abs(d - flow) <= tol))
    return out


def accession(url):
    return url.rstrip('/').split('/')[-2]


def build(stated, actions, prices):
    """-> (balances rows, weekly rows, notes) for every stated week."""
    from dat.prices import close_on_or_before
    bal, weekly, notes, last_r = [], [], [], None
    rows = sorted(stated, key=lambda s: s['week_end'])
    for i, st in enumerate(rows):
        week = st['week_end']
        src = f"8-K {accession(st['filing_url'])}; D and S from the Q3 10-Q, F from the Q2 10-Q, rolled"
        if st['usd_reserve']:
            R = float(st['usd_reserve']) + float(st['usd_cash'] or 0)
            last_r = (R, accession(st['filing_url']), week, bool(st['usd_cash']))
            if not st['usd_cash']:
                src += '; R = USD Reserve only (USD Cash not disclosed)'
        else:
            # Holdings-only row (quarter end). Both neighbouring stated balances include USD Cash: R is rolled from the
            # last stated R by the filed cash flows dated after it, as the R check counts them (method.md). Otherwise
            # (USD Reserve only, flows itemized per 8-K period, not per sub-period): carried.
            nxt = next((r for r in rows[i + 1:] if r['usd_reserve']), None)
            if last_r[3] and nxt and nxt['usd_cash']:
                R = last_r[0] + float(sum(SIGN[a['action']] * dec(a['usd']) for a in actions if last_r[2] < a['week_end'] <= week))
                src += f'; R not stated, rolled from 8-K {last_r[1]} by filed cash flows'
            else:
                R = last_r[0]
                src += f'; R not stated, carried from 8-K {last_r[1]}'
        price_date, s = close_on_or_before(prices, 'MSTR', week)
        closes = {}
        for t in ('STRC', 'BTC'):
            d, closes[t] = close_on_or_before(prices, t, price_date)
            if d != price_date:
                raise LookupError(f'{t}: no close on {price_date} (MSTR price date for week {week})')
        pn = pref_notional(actions, week)
        prefs = [(v, STRK_CONV, v / STRK_CONV) if t == 'STRK' else (v, None, 0) for t, v in pn.items()]
        x = net(float(st['coins']), R, CONVERTS, prefs, class_a(actions, week) + CLASS_B, AWARDS, closes['BTC'], s)
        bal.append({'firm': 'MSTR', 'date': week, 'coins': st['coins'], 'usd_reserve': round(R), 'debt': round(x['D']),
                    'pref_notional': round(x['F']), 'shares_diluted': round(x['S']), 'source': src})
        weekly.append({'firm': 'MSTR', 'week_end': week, 'price_date': price_date, 'p': closes['BTC'], 's': s,
                       'q': closes['STRC'] / 100, 'm': f"{x['mnav']:.6f}", 'n': f"{x['n']:.10g}"})
        notes.append((week, pn['STRC']))
    return bal, weekly, notes


# ---- Step 3: weekly state for BitMine (BMNR), method.md "BitMine mapping" and "BitMine S" ----
BMNR_10Q = 'https://www.sec.gov/Archives/edgar/data/1829311/000162828026048157/bmnr-20260531.htm'
BMNR_A0 = ('2026-05-31', 579_652_432)  # common outstanding, 10-Q balance sheet
BMNR_A1 = ('2026-07-09', 603_226_394)  # common outstanding, 10-Q cover
BMNR_10K = 'https://www.sec.gov/Archives/edgar/data/1829311/000162828026072846/bmnr-20260831.htm'  # FY ended 8/31, filed 2026-11-10
# Later filed common counts, each (date, shares, week holding it, what). The 8/31 balance sheet sits one day after the 8/30
# holdings week (the 9/07 week would add a week of issuance); no buyback in either week.
BMNR_LATER = [('2026-08-31', 613_267_022, '2026-08-30', '10-K balance sheet'), ('2026-11-04', 626_451_021, '2026-11-08', '10-K cover')]
BMNR_COUNT_URL = {'2026-08-31': BMNR_10K, '2026-11-04': BMNR_10K}  # the filing each BMNR_LATER count is in
BMNR_PERIOD = '2026-08-31'  # period of the latest 10-Q/10-K the BitMine anchors come from (dat.refresh checks for newer ones)
BMNR_RSU = 1_097_346  # unvested time-based RSUs at 5/31 (10-Q); no strike, always in S
# Later filed RSU counts, oldest first: (date, count), each used for weeks after its date. 8/31: 10-K (options, warrants unchanged).
BMNR_RSU_LATER = [('2026-08-31', 1_076_449)]
# ETH units BitMine's periodic filings state: (date, units, week whose release it is compared with, filing). The 10-K's date is
# one day after that week's end. check.py compares them with the weekly releases (decision B17).
BMNR_FILED_ETH = [('2026-05-31', 5_416_945, '2026-05-31', '10-Q'), ('2026-08-31', 5_901_837, '2026-08-30', '10-K')]
# (shares, strike) from the 10-Q; in S only while the BMNR close is above the strike.
BMNR_DILUTIVE = [(359_124, 21.10),  # options: weighted-average exercise price (per-grant strikes not disclosed)
                 (2_820_774, 5.40),  # strategic advisor warrants
                 (50_875, 0.0),  # representative warrants: strike not disclosed; 10-Q counts them in the money
                 (10_435_430, 87.50)]  # CVI warrants, expire 2027-03-22
# Excluded: 4,500,000 performance RSUs (conditions unmet at 5/31); 1,280 C-3 warrants (strike not disclosed,
# out of the money per the 10-Q). D = 0: the 10-Q states no debt at 5/31.


def bmnr_rsu(week):
    return next((n for d, n in reversed(BMNR_RSU_LATER) if week > d), BMNR_RSU)


def bmnr_flows(stated, actions):
    """{week: (dR, disclosed cash flows, unexplained)} for each stated week after the first.
    Flows: BMNP net proceeds, estimated ETH cost, buybacks, dividends (actions.csv usd, signed)."""
    rows = sorted(stated, key=lambda s: s['week_end'])
    out = {}
    for prev, cur in zip(rows, rows[1:]):
        w = cur['week_end']
        flow = sum(SIGN[a['action']] * dec(a['usd']) for a in actions if prev['week_end'] < a['week_end'] <= w)
        d = dec(cur['usd_reserve']) - dec(prev['usd_reserve'])
        out[w] = (d, flow, d - flow)
    return out


def md(d):
    return f'{int(d[5:7])}/{d[8:]}'


def bmnr_segments(weeks, flows, closes, actions):
    """-> ({week: (basic shares, estimated shares added that week, label)}, [(anchor week, scale)], first segment's weeks).
    Estimate = max(unexplained dR, 0) / BMNR close. Weeks up to a filed count (A1 7/09 cover, then the FY-end 10-K's 8/31
    balance sheet and 11/04 cover, BMNR_LATER): estimates scaled so the previous anchor + issuance - buybacks = that
    count there. If no week in a segment has an estimate, or the count is below the roll, the gap is spread evenly over its
    weeks (scale None): there is nothing to scale. Weeks after the last anchor: that count + unscaled estimates - buybacks."""
    bb = {}
    for a in actions:
        if a['action'] == 'buyback_common':
            bb[a['week_end']] = bb.get(a['week_end'], 0) + float(a['units'])
    est = {w: max(float(flows[w][2]), 0) / closes[w] if w in flows else 0.0 for w in weeks}
    anchors = [(min(w for w in weeks if w >= BMNR_A1[0]), BMNR_A1[1], f'10-Q cover {BMNR_A1[0]}', BMNR_A1[0])]
    anchors += [(wk, n, f'{what} {d}', d) for d, n, wk, what in BMNR_LATER if wk in weeks]
    for wk, _, _, d in anchors:
        if bb.get(wk):
            raise ValueError(f'buyback in week {wk}, which holds the {d} anchor: cannot tell if it is before or '
                             'after the count; split the week by trade date before rolling')
    out, level, prev, scales, first = {}, float(BMNR_A0[1]), BMNR_A0[0], [], None
    for w in weeks:
        if w <= BMNR_A0[0]:
            out[w] = (float(BMNR_A0[1]), 0.0, 'S anchored 10-Q 5/31 balance sheet')
    for wk, n, what, d in anchors:
        seg = [w for w in weeks if prev < w <= wk]
        gap, total = n - level + sum(bb.get(w, 0) for w in seg), sum(est[w] for w in seg)
        scale = gap / total if total and gap >= 0 else None
        scales.append((wk, scale))
        first = first or seg
        for w in seg:
            add = gap / len(seg) if scale is None else est[w] * scale
            level += add - bb.get(w, 0)
            if w == wk:
                level = float(n)
                out[w] = (level, add, f'S anchored {what} (week holding it)' if w >= d else
                          f'S anchored {what} (one day after the {md(w)} week end)')
            else:
                how = ('an even weekly share of the gap' if scale is None else
                       f'unexplained dR / BMNR close x {scale:.4f}')
                out[w] = (level, add, f'S estimated: {md(prev)} anchor + {how} (scaled to the {md(d)} count)')
        prev = wk
    for w in (x for x in weeks if x > prev):
        d = anchors[-1][3]
        add = est[w]
        level += add - bb.get(w, 0)
        out[w] = (level, add, f'S estimated: {md(d)} anchor + unexplained dR / BMNR close (unscaled) - buybacks')
    return out, scales, first


def bmnr_s_bias(data_dir='data', asof=None):
    """(bias, week): upward bias in BitMine S at week `asof` (default: its last balances.csv week), as a share of S (method.md "BitMine S").
    Staked ETH (data/staking.csv, parse_bmnr's estimate) is costed as a cash purchase, so each week after the one
    holding the latest filed count adds eth_est x ETH close / BMNR close shares via unexplained dR. Upper bound: weeks
    whose unexplained dR is floored at 0 add fewer."""
    from dat.prices import load, close_on_or_before
    prices = load(os.path.join(data_dir, 'prices.csv'))
    stake = {r['week_end']: float(r['eth_est']) for r in read(os.path.join(data_dir, 'staking.csv'))}
    bal = sorted((r for r in read(os.path.join(data_dir, 'balances.csv')) if r['firm'] == 'BMNR'
                  and (asof is None or r['date'] <= asof)), key=lambda r: r['date'])
    weeks = [r['date'] for r in bal]
    a1_week = min((w for w in weeks if w >= BMNR_A1[0]), default=None)
    a1_week = max([a1_week] + [wk for _, _, wk, _ in BMNR_LATER if wk in weeks]) if a1_week else None  # latest filed count
    if a1_week is None:  # at or before the week holding the latest anchor: no estimate yet
        return 0.0, weeks[-1]
    shares = 0.0
    for w in weeks:
        if w <= a1_week:
            continue
        if w not in stake:
            raise LookupError(f'BMNR {w}: no staking estimate in staking.csv (release gives no staked ETH or yield); '
                              'the S bias cannot be computed')
        d, s = close_on_or_before(prices, 'BMNR', w)
        e = close_on_or_before(prices, 'ETH', d)
        if e[0] != d:
            raise LookupError(f'ETH: no close on {d} (BMNR price date for week {w})')
        shares += stake[w] * e[1] / s
    return shares / float(bal[-1]['shares_diluted']), weeks[-1]


def build_bmnr(stated, actions, prices):
    """-> (balances rows, weekly rows, per-week print lines) for BMNR."""
    from dat.prices import close_on_or_before
    stated = sorted(stated, key=lambda s: s['week_end'])
    weeks = [s['week_end'] for s in stated]
    pdate, closes = {}, {}
    for w in weeks:
        pdate[w], closes[w] = close_on_or_before(prices, 'BMNR', w)

    def close(t, w):
        d, c = close_on_or_before(prices, t, pdate[w])
        if d != pdate[w]:
            raise LookupError(f'{t}: no close on {pdate[w]} (BMNR price date for week {w})')
        return c

    issues = sorted(a['week_end'] for a in actions if a['action'] == 'issue_pref' and a['ticker'] == 'BMNP')
    if len(issues) > 1:  # method.md: after a follow-on sale the preference floats, so q = close/100 no longer holds
        raise ValueError(f'follow-on BMNP sale found (issue_pref weeks {issues}): the liquidation preference now floats '
                         f'to max($100, last sale, 10-day average) per method.md; update q before building')
    issue = issues[0]
    flows = bmnr_flows(stated, actions)
    basic, scales, between = bmnr_segments(weeks, flows, closes, actions)
    bal, weekly, lines = [], [], []
    for st in stated:
        w, s = st['week_end'], closes[st['week_end']]
        F = sum(SIGN[a['action']] * float(a['units']) for a in actions
                if a['ticker'] == 'BMNP' and a['action'] in ('issue_pref', 'retire_pref') and a['week_end'] <= w)
        awards = bmnr_rsu(w) + sum(n for n, k in BMNR_DILUTIVE if s > k)
        b, add, label = basic[w]
        p = close('ETH', w)
        x = net(float(st['coins']), float(st['usd_reserve']), [], [(F, None, 0)], b, awards, p, s)
        if w < issue:
            q, qlab = '', 'q blank (BMNP not issued)'
        elif w == issue:
            q, qlab = 0.80, 'q = 0.80 issue price / $100 (BMNP not yet trading)'
        else:
            q, qlab = close('BMNP', w) / 100, 'q = BMNP close / 100'
        bal.append({'firm': 'BMNR', 'date': w, 'coins': st['coins'], 'usd_reserve': round(float(st['usd_reserve'])),
                    'debt': 0, 'pref_notional': round(F), 'shares_diluted': round(x['S']),
                    'source': f"release {accession(st['filing_url'])}; R = cash & marketable securities (incl. securities); "
                              f"D = 0 (10-Q 5/31: no debt); {label}; awards/warrants in S at close {s:.2f}: "
                              f"{awards:,.0f}; {qlab}"})
        weekly.append({'firm': 'BMNR', 'week_end': w, 'price_date': pdate[w], 'p': p, 's': s, 'q': q,
                       'm': f"{x['mnav']:.6f}", 'n': f"{x['n']:.10g}"})
        un = f"unexplained dR={float(flows[w][2]) / 1e6:+,.1f}M" if w in flows else 'first week'
        lines.append(f"{w} {'anchored' if 'anchored' in label else 'estimated'} basic={b:,.0f} est_added={add:,.0f} "
                     f"({un}) S={x['S']:,.0f} m={x['mnav']:.4f} q={q if q == '' else f'{q:.4f}'}")
    lines.append(f'BMNR: issuance estimates {between[0][5:]}..{between[-1][5:]} scaled x{scales[0][1]:.4f} to land on the 7/09 10-Q cover count')
    lines += [f'BMNR: issuance estimates to {wk[5:]} ' + ('spread evenly' if k is None else f'scaled x{k:.4f}')
              + ' to land on the filed count' for wk, k in scales[1:]]
    return bal, weekly, lines


# ---- SharpLink (SBET), method.md "SharpLink mapping": rows per filed holdings date, no preferred ----
SBET_10Q = 'https://www.sec.gov/Archives/edgar/data/1981535/000149315226036620/form10-q.htm'
# Common outstanding: 6/30 balance sheet (221,054,539 issued - 4,071,231 treasury) and 8/03 cover.
SBET_BASIC = [('2026-06-30', 216_983_308, '10-Q 6/30 balance sheet'), ('2026-08-03', 217_223_604, '10-Q cover 8/03'),
              # Q3 10-Q (filed 2026-11-06; reanchored 2026-11-30): 221,338,297 issued - 4,071,231 treasury, and the 11/03 cover
              ('2026-09-30', 217_267_066, 'Q3 10-Q 9/30 balance sheet'), ('2026-11-03', 217_346_200, 'Q3 10-Q cover 11/03')]
SBET_10Q_Q3 = 'https://www.sec.gov/Archives/edgar/data/1981535/000149315226050483/form10-q.htm'
SBET_PERIOD = '2026-09-30'  # period of the latest 10-Q the SBET anchors come from (dat.refresh checks for newer ones)
SBET_RSU = 1_315_859  # unvested time-based RSUs at 6/30 (10-Q); no strike, always in S
# From 9/30 the Q3 10-Q's counts replace the 6/30 RSUs and the SBET_AWARDS_FROM grants: 2,479,506 unvested time-based RSUs
# (Note 9 table) + 328,756 performance RSUs with no grant date yet. Warrants and options itemize as at 6/30 (16,312,635
# warrants, 252 not itemized; 3,146 options at $122.88), so SBET_DILUTIVE is unchanged.
SBET_AWARDS_Q3 = ('2026-09-30', 2_479_506 + 328_756)
# (from, shares) added to S from that date. PSUs are in S per Strategy's definition (method.md).
SBET_AWARDS_FROM = [('2026-06-30', 49_265),  # performance RSUs without a grant date, outstanding at 6/30 (10-Q)
                    ('2026-07-31', 1_456_375),  # time-based RSUs granted in July 2026 (10-Q Note 14); 7/31 assumed
                    ('2026-07-31', 728_183)]  # performance RSUs granted in July 2026 (10-Q Note 14); 7/31 assumed
# (shares, strike, outstanding from) from the 10-Q; in S only while the SBET close is above the strike.
SBET_DILUTIVE = [(80_000, 0.0001, ''),  # pre-funded warrants (Chairman)
                 (1_382_007, 6.15, ''), (691_004, 6.77, ''), (691_004, 7.38, ''), (691_004, 8.00, ''),  # Consensys
                 (2_764_013, 7.68, ''),  # placement agent warrants
                 (10_013_351, 8.15, '2026-06-23'),  # June 2026 investor warrants, issued at the offering's close
                 (3_146, 122.88, '')]  # options: weighted-average exercise price
# Excluded: 252 warrants in the 10-Q total (16,312,635) not itemized by tranche. D = 0 and F = 0: no debt, converts or preferred outstanding (10-Q 6/30).


def sbet_basic(actions, week):
    """(basic shares, label): the latest anchor on or before week (else the first), rolled by filed issue/buyback units."""
    d, level, label = max((a for a in SBET_BASIC if a[0] <= week), default=SBET_BASIC[0])
    deltas = [(r['week_end'], SIGN[r['action']] * float(r['units'])) for r in actions
              if r['action'] in ('issue_common', 'buyback_common')]
    return rolled(level, d, deltas, week), label + ('' if d == week else ', rolled by filed issuance and buybacks')


def sbet_awards(week):
    if week >= SBET_AWARDS_Q3[0]:
        return SBET_AWARDS_Q3[1]
    return SBET_RSU + sum(n for d, n in SBET_AWARDS_FROM if week >= d)


def sbet_options(week):
    return [(n, k) for n, k, since in SBET_DILUTIVE if since <= week]


def sbet_reserve(stated, actions, week):
    """(R, label): stated cash where the filing gives it, else rolled from the nearest stated cash by filed cash flows."""
    from datetime import date
    have = {s['week_end']: float(s['usd_reserve']) for s in stated if s['usd_reserve']}
    if week in have:
        return have[week], 'R = cash, balance sheet'
    d = min(have, key=lambda x: abs((date.fromisoformat(x) - date.fromisoformat(week)).days))
    flows = [(a['week_end'], SIGN[a['action']] * float(a['usd'])) for a in actions]
    return rolled(have[d], d, flows, week), (f'R rolled from {d} balance-sheet cash by filed cash flows (operating costs '
                                             'and staking revenue not itemized)')


def build_sbet(stated, actions, prices):
    """-> (balances rows, weekly rows, print lines) for SBET, one per filed holdings date."""
    from dat.prices import close_on_or_before
    bal, weekly, lines = [], [], []
    for st in sorted(stated, key=lambda s: s['week_end']):
        w = st['week_end']
        pdate, s = close_on_or_before(prices, 'SBET', w)
        d, p = close_on_or_before(prices, 'ETH', pdate)
        if d != pdate:
            raise LookupError(f'ETH: no close on {pdate} (SBET price date for {w})')
        b, blab = sbet_basic(actions, w)
        R, rlab = sbet_reserve(stated, actions, w)
        x = net(float(st['coins']), R, [], [(0.0, k, n) for n, k in sbet_options(w)], b, sbet_awards(w), p, s)
        in_s = x['S'] - b - sbet_awards(w)
        bal.append({'firm': 'SBET', 'date': w, 'coins': st['coins'], 'usd_reserve': round(R), 'debt': 0, 'pref_notional': 0,
                    'shares_diluted': round(x['S']),
                    'source': f"filing {accession(st['filing_url'])}; filed holdings date (SharpLink states holdings only on "
                              f"some dates); C = Total ETH Holdings incl. LsETH and weETH as-if redeemed; {rlab}; D = 0, "
                              f"F = 0 (10-Q 6/30); S basic: {blab}; RSUs {sbet_awards(w):,}; warrants/options in S at "
                              f"close {s:.2f}: {in_s:,.0f}; q blank (no preferred)"})
        weekly.append({'firm': 'SBET', 'week_end': w, 'price_date': pdate, 'p': p, 's': s, 'q': '',
                       'm': f"{x['mnav']:.6f}", 'n': f"{x['n']:.10g}"})
        lines.append(f"SBET {w} basic={b:,.0f} S={x['S']:,.0f} R={R / 1e6:,.3f}M ({rlab}) m={x['mnav']:.4f}")
    return bal, weekly, lines


def read(path):
    with open(path, newline='') as f:
        return list(csv.DictReader(f))


def load(data_dir, firm):
    """One firm's (balances by date, {week: weekly row with float p and s}, stated by week, actions)."""
    pick = lambda f: [r for r in read(os.path.join(data_dir, f)) if r['firm'] == firm]
    bal = sorted(pick('balances.csv'), key=lambda b: b['date'])
    weekly = {r['week_end']: {**r, 'p': float(r['p']), 's': float(r['s'])} for r in pick('weekly.csv')}
    return bal, weekly, sorted(pick('stated.csv'), key=lambda r: r['week_end']), pick('actions.csv')


def write(path, fields, rows):
    with open(path, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator='\n')
        w.writeheader()
        w.writerows(rows)


BEHIND_FIELDS = ['firm', 'last_week', 'since', 'filing_url', 'reason']


def read_behind(data_dir='data'):
    """Firms dat.refresh held at their last good rows (data/behind.csv); [] when none or no file."""
    path = os.path.join(data_dir, 'behind.csv')
    return read(path) if os.path.exists(path) else []


def m_usd(x):
    return f'{float(x) / 1e6:+,.1f}M'


def main(data_dir='data'):
    from dat.prices import load
    all_stated, all_actions = read(os.path.join(data_dir, 'stated.csv')), read(os.path.join(data_dir, 'actions.csv'))
    firm = lambda rows, f: [r for r in rows if r['firm'] == f]
    stated, actions = firm(all_stated, 'MSTR'), firm(all_actions, 'MSTR')
    prices = load(os.path.join(data_dir, 'prices.csv'))
    bal, weekly, notes = build(stated, actions, prices)
    b_bal, b_weekly, b_lines = build_bmnr(firm(all_stated, 'BMNR'), firm(all_actions, 'BMNR'), prices)
    s_bal, s_weekly, s_lines = build_sbet(firm(all_stated, 'SBET'), firm(all_actions, 'SBET'), prices)
    write(os.path.join(data_dir, 'balances.csv'), BAL_FIELDS, b_bal + bal + s_bal)  # firms sorted, as in actions.csv
    write(os.path.join(data_dir, 'weekly.csv'), WEEK_FIELDS, b_weekly + weekly + s_weekly)
    print(f'balances.csv {len(bal)} MSTR + {len(b_bal)} BMNR + {len(s_bal)} SBET rows, weekly.csv {len(weekly)} MSTR + '
          f'{len(b_weekly)} BMNR + {len(s_weekly)} SBET rows (SBET: filed holdings dates only)')
    print('\n'.join(b_lines))
    print('\n'.join(s_lines))
    print('BMNR: R not rolled; releases don\'t itemize flows')
    checks, bad = {c[0]: c[1:] for c in reserve_checks(stated, actions)}, []
    for st in sorted(stated, key=lambda s: s['week_end']):
        week = st['week_end']
        if week not in checks:
            print(f'{week} no R check: ' + ('first stated USD Reserve' if st['usd_reserve'] else 'USD Reserve not stated'))
            continue
        kind, d, flow, tol, ok = checks[week]
        if kind == 'none':
            print(f'{week} unexplained dR = ${float(d) / 1e6:,.1f}M (no itemized flows; unchecked); '
                  f'dR - actions.csv flows = {m_usd(d - flow)}')
            continue
        label = 'R (reserve+cash) vs actions.csv flows' if kind == 'R' else 'USD Reserve vs itemized reserve_in - reserve_out'
        print(f'{week} {label}: d={m_usd(d)} flows={m_usd(flow)} diff={m_usd(d - flow)} tol=±{float(tol) / 1e6:,.1f}M '
              f'{"OK" if ok else "FAIL"}')
        if not ok:
            bad.append(week)
    missing = [w['week_end'] for w in weekly if not (w['m'] and w['q'])]
    missing += [w['week_end'] for w in b_weekly + s_weekly if not w['m']]
    print(f'm and q (STRC) present for {len(weekly) - len(missing)}/{len(weekly)} weeks' + (f'; missing {missing}' if missing else ''))
    strc = dict(notes)[STRC_CHECK[0]]
    strc_ok = round(strc) == STRC_CHECK[1]
    print(f'STRC notional {STRC_CHECK[0]} = {strc:,.0f} (expect {STRC_CHECK[1]:,}) {"OK" if strc_ok else "FAIL"}')
    q3 = dict(notes).get('2026-09-30')
    q3_ok = True
    if q3 is not None:  # Q3 10-Q: the 8-K roll sits below the settled count by the repurchases executed but unsettled at 9/30
        gap = Q3_STRC[0] - q3
        q3_ok = gap > 0 and 0.95 <= Q3_STRC[1] / gap <= 1.0  # payable is cost: at or just under the notional it retires
        print(f'STRC 2026-09-30 8-K roll {q3:,.0f}; 10-Q settled {Q3_STRC[0]:,}, {gap:,.0f} higher; 10-Q payable for unsettled '
              f'repurchases ${Q3_STRC[1]:,} ({Q3_STRC[1] / gap:.4f} of it) {"OK" if q3_ok else "FAIL"}')
    if bad:
        print(f'reserve check FAILED: {bad}')
    return 1 if bad or missing or not strc_ok or not q3_ok else 0


def staking_sensitivity(data_dir='data'):
    """Signed share reduction after repricing inferred rewards and refitting every anchor."""
    bal, weekly, stated, actions = load(data_dir, 'BMNR')
    flows = bmnr_flows(stated, actions)
    stake = {r['week_end']: float(r['eth_est']) for r in read(os.path.join(data_dir, 'staking.csv'))}
    adjusted = {w: (d, flow, float(rest) - stake[w] * weekly[w]['p'])
                for w, (d, flow, rest) in flows.items()}
    def fit(values):
        return bmnr_segments(sorted(weekly), values, {w:r['s'] for w,r in weekly.items()}, actions)[0]
    base, revised = fit(flows), fit(adjusted)
    return {r['date']: (base[r['date']][0] - revised[r['date']][0]) / float(r['shares_diluted']) for r in bal}


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
