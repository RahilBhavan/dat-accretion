"""Capital map: parsers, committed data and generated pages. Offline."""
import collections, os, re
import pytest
from dat import backers, capital, deals, f13
from dat.investors import GROUPS, KIND, NAME, group_of


@pytest.fixture(scope='module')
def d():
    return capital.data()


@pytest.fixture(scope='module')
def pages():
    return capital.build()


TABLE = '''<table><tr><td>Name of Selling Stockholder</td><td>Owned</td><td>To be sold</td><td>After</td></tr>
<tr><td>1.</td><td>Alpha Fund LP (2)</td><td>1,500<sup>3</sup></td><td>1,000</td><td>500</td></tr>
<tr><td>Jane Q. Public</td><td>20</td><td>20</td><td>-</td></tr><tr><td>Total</td><td>1,520</td><td>1,020</td><td>500</td></tr></table>
<table><tr><td>Unrelated</td><td>9</td><td>9</td><td>9</td></tr></table>'''


def test_resale_table_reads_the_offered_column_and_skips_totals_and_other_tables():
    assert backers.resale_rows(TABLE, {'offered': 1}) == [('Alpha Fund LP', 1000), ('Jane Q. Public', 20)]


def test_resale_total_mismatch_raises(monkeypatch):
    monkeypatch.setattr(backers, 'fetch', lambda url: TABLE)
    spec = dict(firm='X', deal='X', filed='2026-01-01', unit='shares', offered=1, url='u', total=1021)
    with pytest.raises(ValueError, match='sum to 1,020'):
        backers.parse_resale(spec)
    rows = backers.parse_resale({**spec, 'total': 1020})
    assert [(r['holder'], r['units']) for r in rows] == [('Alpha Fund LP', 1000), ('Individuals and family trusts', 20)]


def test_only_13d_and_13g_filers_are_named_as_people():
    assert backers.is_person('Jane Q. Public') and backers.is_person('Public Family Trust') and backers.is_person('J. Roe (Part of Digital Strat)')
    assert not backers.is_person('Pantera Blockchain Fund LP')
    assert backers.same_person('Joseph Lubin', {'Joseph Michael Lubin'}) and not backers.same_person('Alison Lubin', {'Joseph Michael Lubin'})


def test_committed_resale_rows_add_up_and_name_no_unlisted_person(d):
    by = collections.Counter()
    for r in d['resale']:
        by[r['deal']] += r['units']
    assert by == {s['deal']: s['total'] + s.get('diff', 0) for s in backers.RESALE}
    for r in d['resale']:
        if backers.is_person(r['holder']) and not r['holder'].startswith('Individuals'):
            assert backers.same_person(r['holder'], {o['holder'] for o in d['ownership'] if o['firm'] == r['firm']}), r['holder']


def test_13f_instrument_and_unknown_cusip():
    assert f13.instrument('820014405', '') == ('SBET', 'common')
    assert f13.instrument('820014405', 'Put') == ('SBET', 'put')
    assert f13.instrument('594972958', '') == ('MSTR', 'put') and f13.instrument('594972AS0', '') == ('MSTR', 'convertible')
    assert f13.instrument('037833100', '') is None
    with pytest.raises(ValueError, match='unknown CUSIP'):
        f13.instrument('820014777', '')


def test_13f_amendments_restate_or_add():
    k = ('SBET', 'common')
    f = lambda day, units, adds: {'cik': 1, 'manager': 'M', 'period': 'P', 'filed': day, 'accession': day, 'adds': adds, 'lines': {k: [units, units]} if units else {}}
    book = lambda *fs: f13.positions(fs)[1, 'P']['lines'].get(k, [0])[0]
    assert book(f('1', 10, False), f('2', 5, True)) == 15
    assert f13.positions([f('1', 10, False), f('2', 5, True)])[1, 'P']['sources'][k] == ['1', '2']
    assert f13.positions([f('1', 0, False), f('2', 5, True)])[1, 'P']['sources'][k] == ['2']
    assert f13.positions([f('1', 10, False), f('2', 7, False)])[1, 'P']['sources'][k] == ['2']
    sources = capital.holding_sources([f13.citations(1, ['SYN1', 'SYN2'])])
    assert 'SYN1-index.htm' in sources and 'SYN2-index.htm' in sources
    assert book(f('2', 7, False), f('1', 10, False)) == 7  # filing order, not input order
    assert book(f('1', 10, False), f('2', 0, False)) == 0  # a restatement that drops the position removes it


def test_13f_prices_match_exchange_closes(d):
    """The median of value / units across filers is an independent read of the close this project already stores."""
    from dat.balances import read
    close = {(r['ticker'], r['date']): float(r['close']) for r in read('data/prices.csv')}
    checked = 0
    for (firm, period), price in d['price'].items():
        if (firm, period) in close:
            assert price == pytest.approx(close[firm, period], rel=0.005), (firm, period)
            checked += 1
    assert checked >= 3


def test_highbridge_13g_equals_13f_shares_plus_the_warrants_sold(d):
    """The inference on the page rests on this identity, on both dates."""
    shares = {r['period']: r['units'] for r in d['f13_holders'] if (r['group'], r['firm'], r['instrument']) == ('highbridge', 'SBET', 'common')}
    filed = {r['event']: r['units'] for r in d['ownership'] if (r['group'], r['firm']) == ('highbridge', 'SBET')}
    warrants = int(d['term']['SBET-2026-06-RD']['warrant_units']['num'])
    for day in ('2026-06-30', '2026-09-30'):
        assert filed[day] == shares[day] + warrants


def test_every_term_has_its_value_in_its_quote(d):
    assert len(d['terms']) == sum(len(x[6]) for x in deals.DEALS)
    for t in d['terms']:
        assert t['filing_url'].startswith('https://www.sec.gov/') and t['quote']
        if t['unit'] not in ('name', 'text'):
            assert deals.has_value(t['num'], t['quote']), t
    assert not deals.has_value(6.16, 'at $6.15 per share') and deals.has_value(6e9, 'up to $6.0 billion')


def test_groups_are_unique_and_every_slug_resolves(d):
    assert len({g[0] for g in GROUPS}) == len(GROUPS) == len(NAME) == len(KIND)
    assert {r['investor'] for r in d['reasons']} <= set(NAME)
    assert group_of('JAK Opportunities XIX LLC') == 'atw' and group_of('Blackstone CSP-MST FMAP Fund') == 'monashee'
    assert group_of('Blackstone Inc') is None


def test_pages_link_only_to_pages_that_exist(pages):
    for path, text in pages.items():
        for href in re.findall(r'href="([^"#]+)(?:#[^"]*)?"', text):
            if href.startswith('http'):
                assert href.startswith('https://www.sec.gov/') or href == 'https://www.iex.io/legal/hist-data-terms', href
                continue
            target = os.path.normpath(os.path.join(os.path.dirname(path), href.split('?')[0]))
            if target.startswith('../data/'):
                assert os.path.exists(target[3:]), target
            elif target.startswith('../'):
                assert os.path.exists(os.path.join('site', target[3:])), target
            else:
                assert target in pages, (path, target)


def test_pages_follow_the_framing_rules(pages):
    banned = re.compile(r'\u2014|\b(undervalued|overvalued|opportunity to|bullish|bearish|smart money|price target)\b', re.I)
    for path, text in pages.items():
        body = re.sub(r'title="[^"]*"', '', text[text.index('<main'):])  # titles hold the filings' own words
        assert not banned.search(body), (path, banned.search(body).group())
        assert text.count('<h1') == 1 and 'nan' not in re.findall(r'>(nan|None)<', body)


def test_rates_keep_their_percent_sign(pages):
    assert '5% of gross proceeds' in pages['firms/SBET.html']


def test_a_tiered_or_partial_fee_is_never_turned_into_dollars(d):
    for r in capital.fees(d):
        if r['words'] and r['usd']:
            assert 'gross minus net' in r['basis'] or r['deal'] == 'FWDI-2025-09-PIPE', r['deal']
        assert r['usd'] or r['words'], r['deal']


def test_daily_history_matches_split_adjusted_13f(d):
    from dat.capital_prices import adjusted
    daily = {(r['firm'], r['date']): float(r['close']) for r in d['daily']}
    assert len(daily) == len(d['daily'])
    assert {f for f, _ in daily} == set(backers.FIRMS) and {r['source'] for r in d['daily']} == {'SEC', 'IEX'}
    assert all(v > 0 for v in daily.values())
    matched = 0
    for (f, day), median in d['price'].items():
        if (f, day) in daily:  # an independent read of the same close, from fund managers' filings
            assert daily[f, day] == pytest.approx(adjusted(f, day, median), rel=.005, abs=.0051)  # the SEC rounds to cents
            matched += 1
    assert matched >= 15
    assert adjusted('ASST', '2025-05-26', 1.35) == 27
    assert adjusted('NAKA', '2025-06-19', 5) == 200
    assert adjusted('SBET', '2025-05-26', 6.15) == 6.15


def test_timeline_shows_transactions_and_separates_other_instruments(d, pages):
    assert ('2026-03-18', 'Multicoin sale', 4.44) in [r[:3] for r in capital.events(d, 'FWDI')]
    assert ('2026-10-08', 'Consensys Software sale', 8.39) in [r[:3] for r in capital.events(d, 'SBET')]
    assert all(p is None for _, _, p, _ in capital.events(d, 'MSTR'))
    for f in backers.FIRMS:
        page = pages[f'firms/{f}.html']
        assert page.count('data-index=') == len(capital.events(d, f))
        assert 'id="closes"' in page and 'daily.csv' in page


def test_matrix_includes_all_rows_in_denominator_and_groups_vehicles(d, pages):
    shares = capital.registered_shares(d)
    assert shares['pantera', 'DFDV'] == pytest.approx(.4195, abs=.0001)
    assert len([s for s, _ in shares if s == 'republic-digital']) == 8
    page = pages['index.html']
    assert 'XXI (note face value)' in page
    for spec in backers.RESALE:
        f = spec['firm']
        assert f'href="firms/{f}.html">{f}</a>' in page
        assert 'id="resale"' in pages[f'firms/{f}.html']


def test_fee_bars_show_only_comparable_rates_with_cost_flag(d, pages):
    page = pages['index.html']
    fees = [r for r in capital.fees(d) if r['eff']]
    assert page.count('class="cost"') == len(fees)
    assert page.count('%*</b>') == sum(r['basis'].startswith('gross minus net') for r in fees)
    assert next(r['filing_url'] for r in fees if r['deal'] == 'SBET-2025-05-PIPE') == d['term']['SBET-2025-05-PIPE']['agent_fee_usd']['filing_url']


def test_resale_identifies_amending_prospectus(pages):
    page = pages['firms/HSDT.html']
    assert '000110465925100503' in page
    assert '000110465925112792' in page
    assert 'supplement' in page
