"""Playbook data (`python -m dat.playbook`, and every `dat.build_site`): filed states, payout rates and disclosures -> site/playbook.json. stdlib only.

The Playbook page runs hypotheticals in the browser (site/playbook-model.js). This module supplies only filed or already
derived inputs: each week's balance state exactly as the engine rebuilds it, filed common sales, the stated preferred
dividend rates, one filed offering as a worked example, and what each firm's filings state. No hypothetical is computed here.
"""
import json, os, sys
from dat.balances import load, read
from dat.strategy_register import PREFERRED
from dat.strc import NOTICES, due, monitor
from dat.engine import states, state_net
from dat.prices import load as load_prices, close_on_or_before

SEC = 'https://www.sec.gov/Archives/edgar/data/'
MSTR_WEEK = SEC + '1050446/000119312526504333/mstr-20261221.htm'
BMNR_WEEK = SEC + '1829311/000149315226057580/ex99-1.htm'
BMNR_BUYBACK = SEC + '1829311/000149315226056596/ex99-1.htm'
BMNR_10K = SEC + '1829311/000162828026072846/bmnr-20260831.htm'
SBET_Q3 = SEC + '1981535/000149315226050719/ex99-1.htm'
SBET_DEAL = SEC + '1981535/000149315226029804/form8-k.htm'
SBET_BUYBACK = SEC + '1981535/000149315226031202/form8-k.htm'
SBET_10Q = SEC + '1981535/000149315226050483/form10-q.htm'
BMNP_TERMS = SEC + '1829311/000149315226028140/ex3-1.htm'  # Certificate of Designations
MSTR_10Q = SEC + '1050446/000105044626000060/mstr-20260930.htm'
FWP = SEC + '1050446/000119312526363557/d431748dfwp.htm'

# Stated dividend rate per $100 of preferred. STRC's is variable and comes from the latest notice in dat/strc.py NOTICES.
_, STRC_UNTIL, STRC_RATE, STRC_NOTICE = NOTICES[-1]
RATES = {'MSTR': {p.ticker: p.rate_pct / 100 for p in PREFERRED} | {'STRC': STRC_RATE}, 'BMNR': {'BMNP': .095}, 'SBET': {}}
RATE_SOURCE = {
    'MSTR': (f'STRC pays {STRC_RATE:.2%}, the rate stated for record dates through {STRC_UNTIL}; STRF, STRD and STRE pay 10%; STRK pays 8%. '
             'Convertible note interest is not included.', SEC + '1050446/' + STRC_NOTICE),
    'BMNR': ('BMNP pays 9.50% on $100.', BMNP_TERMS), 'SBET': ('SharpLink has no preferred stock or debt.', SBET_10Q)}
RATE_UNTIL = {'MSTR': STRC_UNTIL}  # last record date the stated STRC rate covers; the page and the build warn after it
FIRMS = {'MSTR': ('Strategy', 'BTC', 'STRC'), 'BMNR': ('BitMine', 'ETH', 'BMNP'), 'SBET': ('SharpLink', 'ETH', None)}

READ_ON = '2026-12-26'
# (what, {firm: (short answer, detail, filing)}). Each answer describes the cited filing, read on READ_ON.
DISCLOSURES = [
    ('Coins held', {
        'MSTR': ('Weekly', 'Total BTC in each Monday 8-K.', MSTR_WEEK),
        'BMNR': ('Weekly', 'Total ETH in each weekly release.', BMNR_WEEK),
        'SBET': ('Some dates', 'Total ETH on the dates a filing chooses to state it, not weekly.', SBET_Q3)}),
    ('Cash', {
        'MSTR': ('Weekly', 'USD Reserve and USD Cash, stated separately.', MSTR_WEEK),
        'BMNR': ('Weekly, combined', 'One figure for cash and marketable securities.', BMNR_WEEK),
        'SBET': ('Quarterly', 'On the balance sheet.', SBET_Q3)}),
    ('Share count', {
        'MSTR': ('Quarterly', 'Counts in the 10-Q; the 8-K gives the shares sold each week, so the count can be rolled.', MSTR_10Q),
        'BMNR': ('Quarterly', 'Counts in the 10-Q and 10-K. The weekly release gives none, so this project estimates it.', BMNR_10K),
        'SBET': ('Quarterly', 'Counts in the 10-Q.', SBET_10Q)}),
    ('Common stock sold', {
        'MSTR': ('Weekly', 'Shares and net proceeds, after commission.', MSTR_WEEK),
        'BMNR': ('Not in the weekly release', 'The release does not state shares sold or proceeds.', BMNR_WEEK),
        'SBET': ('Per deal', 'Shares, price, warrants and the 2.0% placement fee.', SBET_DEAL)}),
    ('Common stock bought back', {
        'MSTR': ('Weekly', 'Shares and dollars, with a line even when it is zero.', MSTR_WEEK),
        'BMNR': ('In weeks with buybacks', 'Shares each time; the average price in some releases and not in others.', BMNR_BUYBACK),
        'SBET': ('Per period', 'Shares and average price.', SBET_BUYBACK)}),
    ('Price paid for coins', {
        'MSTR': ('Weekly', 'Dollars and average price, including fees.', MSTR_WEEK),
        'BMNR': ('Not in the weekly release', 'ETH acquired is stated in coins, with no dollars paid.', BMNR_WEEK),
        'SBET': ('Per period', 'Dollars and weighted average price, including fees.', SBET_BUYBACK)}),
    ('Staking income', {
        'MSTR': ('Does not apply', 'Strategy holds bitcoin.', MSTR_WEEK),
        'BMNR': ('Annualized only, weekly', 'Staked ETH and an annualized figure; rewards received are not split from ETH acquired.', BMNR_WEEK),
        'SBET': ('Quarterly', 'Staking revenue in dollars.', SBET_Q3)}),
    ('Net coins per share', {
        'MSTR': ('Published', 'Defined in its glossary and updated on its dashboard.', FWP),
        'BMNR': ('Not in the weekly release', 'The release states no per-share holdings figure.', BMNR_WEEK),
        'SBET': ('Not in the results release', 'The release names ETH per share as a goal and gives no figure.', SBET_Q3)}),
]
# SharpLink's registered direct offering, signed 2026-06-22 (8-K, Item 1.01).
DEAL = {'firm': 'SBET', 'signed': '2026-06-22', 'state': '2026-06-16', 'shares': 10_013_351, 'price': 7.49, 'fee_pct': 2.0,
        'warrants': 10_013_351, 'strike': 8.15, 'url': SBET_DEAL}


def partial(firm, week):
    """Quarter-end holdings rows cover part of a week, so a weekly rule makes no trade on them."""
    return firm != 'SBET' and week[5:] in ('03-31', '06-30', '09-30', '12-31')


def firm_weeks(data_dir, firm):
    bal, weekly, stated, actions = load(data_dir, firm)
    sts = states(firm, bal, weekly, stated, actions)
    from dat.observation import issue
    filings = {r["week_end"]: r for r in stated}
    attribution = [r for r in read(os.path.join(data_dir, 'attribution.csv')) if r['firm'] == firm]
    effects, decisions = {}, {}
    for row in attribution:
        week = effects.setdefault(row['week_end'], {})
        key = row['action']
        week[key] = week.get(key, 0) + float(row['dn_exact'])
        if key in ('issue_common', 'issue_pref', 'est_issuance', 'retire_pref', 'buyback_common'):
            decisions.setdefault(row['week_end'], []).append(dict(
                action=key, ticker=row['ticker'], usd=float(row['usd']), dn=float(row['dn_exact']),
                ratio=float(row['m'] or row['q']), url=row['filing_url']))
    sale_m = {(r['week_end'], r['usd']): float(r['m']) for r in read(os.path.join(data_dir, 'attribution.csv'))
              if r['firm'] == firm and r['action'] == 'issue_common'}
    out = []
    for w in sorted(sts):
        st, x = sts[w], state_net(sts[w])
        sales = [{'usd': float(a['usd']), 'units': float(a['units']), 'm': sale_m[(w, format(float(a['usd']), '.0f'))]}
                 for a in actions if a['action'] == 'issue_common' and a['week_end'] == w and w != bal[0]['date']]
        retired = [a for a in actions if a['action'] == 'retire_pref' and a['ticker'] == FIRMS[firm][2] and a['week_end'] == w]
        out.append({'week_end': w, 'price_date': weekly[w]['price_date'], 'q_date': weekly[w].get('q_date') or None, 'filed': filings[w]['filed'],
                    'offering': issue(dict(firm=firm, week_end=w)), 'url': filings[w]['filing_url'], 'C': st['C'], 'R': st['R'], 'p': st['p'], 's': st['s'],
                    'q': float(weekly[w]['q']) if weekly[w]['q'] else None, 'common': st['basic'] + st['awards'],
                    'prefs': st['prefs'], 'options': [list(o) for o in st['options']], 'n': x['n'], 'm': x['mnav'],
                    'S': x['S'], 'sales': sales, 'effects': effects.get(w), 'decisions': decisions.get(w, []),
                    'retired': {'usd': sum(float(a['usd']) for a in retired), 'units': sum(float(a['units']) for a in retired)},
                    'partial': partial(firm, w)})
        if firm == 'MSTR':
            out[-1]['flows'] = [dict(action=a['action'], ticker=a['ticker'], usd=float(a['usd']),
                                     units=float(a['units'] or 0)) for a in actions if a['week_end'] == w]
    return out, sts


def deal_example(data_dir, weeks):
    """The filed offering against the last filed state before it, at the ETH close and the prior SBET close."""
    prices = load_prices(os.path.join(data_dir, 'prices.csv'))
    st = next(w for w in weeks if w['week_end'] == DEAL['state'])
    pday, p = close_on_or_before(prices, 'ETH', DEAL['signed'])
    mday, market = close_on_or_before(prices, 'SBET', '2026-06-21')  # the last close before signing
    n = (st['C'] + st['R'] / p) / st['S']
    return {**DEAL, 'p': p, 'p_date': pday, 'market': market, 'market_date': mday, 'n': n, 'S': st['S']}


def quote(prices, ticker, week):
    """(date, price): the latest price by the week's end, however old. Pages print its date beside it."""
    return max(((r['date'], float(r['close'])) for r in prices if r['ticker'] == ticker and r['date'] <= week), default=(None, None))


def build(data_dir='data', pages=None):
    from dat.weekly_audit import audit
    audit(data_dir)
    firms = {}
    prices = load_prices(os.path.join(data_dir, 'prices.csv'))
    closes = {(r['date'], r['ticker']): float(r['close']) for r in prices}
    for firm, (name, coin, pref) in FIRMS.items():
        weeks, sts = firm_weeks(data_dir, firm)
        last = sts[weeks[-1]['week_end']]
        text, url = RATE_SOURCE[firm]
        missing = {t for t, v in last['prefs'].items() if v and t not in RATES[firm]}
        if missing:
            raise ValueError(f'{firm}: no stated dividend rate for {sorted(missing)}; add it to dat/playbook.py RATES')
        quotes = {t: quote(prices, t, weeks[-1]['week_end']) for t in last['prefs']}
        firms[firm] = {'name': name, 'coin': coin, 'pref': pref, 'weeks': weeks, 'converts': [list(c) for c in last['converts']],
                       # Each preferred's latest price by the week's end, or null, and its own date.
                       'quotes': {t: q[1] for t, q in quotes.items()}, 'quote_dates': {t: q[0] for t, q in quotes.items()},
                       'conv': last['conv'], 'rates': RATES[firm], 'rate_until': RATE_UNTIL.get(firm), 'rate_note': text, 'rate_url': url}
    monitor(firms['MSTR']['weeks'])
    # Match both stocks to the same BTC dates. ASST has quotes but no weekly treasury model.
    daily = os.path.join(data_dir, 'capital', 'daily.csv')
    stocks = {(r['date'], r['firm']): float(r['close']) for r in read(daily)
              if r['firm'] in ('MSTR', 'ASST')} if os.path.exists(daily) else {}
    paired = [[day, price, stocks[day, 'MSTR'], stocks[day, 'ASST']]
              for (day, ticker), price in sorted(closes.items())
              if ticker == 'BTC' and price > 0 and all(stocks.get((day, t), 0) > 0 for t in ('MSTR', 'ASST'))]
    disc = [{'what': what, 'firms': {f: {'answer': a, 'detail': d, 'url': u} for f, (a, d, u) in by.items()}}
            for what, by in DISCLOSURES]
    urls = {c['url'] for r in disc for c in r['firms'].values()} | {f['rate_url'] for f in firms.values()} | {DEAL['url']}
    urls.update(w['url'] for firm in firms.values() for w in firm['weeks'] if w.get('url'))
    eth_pairs = [[day, p, closes[day, 'BMNR'], closes[day, 'SBET']]
                 for (day, t), p in sorted(closes.items()) if t == 'ETH' and p > 0
                 and all(closes.get((day, k), 0) > 0 for k in ('BMNR', 'SBET'))]
    return {'eth_pairs': eth_pairs, 'btc_pairs': paired, 'firms': firms, 'deal': deal_example(data_dir, firms['SBET']['weeks']), 'disclosures': disc, 'read_on': READ_ON,
            'pages': pages(urls) if pages else {}}


def main(data_dir='data', out='site/playbook.json'):
    from dat.build_site import filing_pages
    d = build(data_dir, pages=lambda urls: filing_pages(urls, os.path.dirname(out)))
    with open(out, 'w') as f:
        json.dump(d, f, indent=1, sort_keys=True)
        f.write('\n')
    if message := due():
        print(f'WARNING {message}', file=sys.stderr)
    print(f"{out}: {', '.join(k + ' ' + v['weeks'][-1]['week_end'] for k, v in d['firms'].items())}")
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
