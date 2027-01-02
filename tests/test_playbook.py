"""Playbook data (dat/playbook.py): the states match weekly.csv, sourced inputs match the filings' rows. Arithmetic is
tested in node (site-src/playbook/model.test.mjs)."""
import json
import os
import pytest
from dat import playbook
from dat.balances import read
from dat.build_site import filing_pages


@pytest.fixture(scope='module')
def book():
    return json.loads(json.dumps(playbook.build(pages=filing_pages)))


def test_every_filed_week_is_present_with_weekly_csv_n_and_m(book):
    rows = read('data/weekly.csv')
    assert sum(len(f['weeks']) for f in book['firms'].values()) == len(rows)
    by = {(k, w['week_end']): w for k, f in book['firms'].items() for w in f['weeks']}
    for r in rows:
        w = by[(r['firm'], r['week_end'])]
        assert w['n'] == pytest.approx(float(r['n']), rel=1e-9) and w['m'] == pytest.approx(float(r['m']), abs=1e-6)


def test_filed_common_sales_match_actions_after_each_firms_anchor_week(book):
    for k, f in book['firms'].items():
        first = f['weeks'][0]['week_end']
        filed = [a for a in read('data/actions.csv') if a['firm'] == k and a['action'] == 'issue_common' and a['week_end'] > first]
        assert sum(x['usd'] for w in f['weeks'] for x in w['sales']) == sum(float(a['usd']) for a in filed)


def test_deal_example_is_the_filed_offering(book):
    [row] = [a for a in read('data/actions.csv') if a['firm'] == 'SBET' and a['action'] == 'issue_common'
             and a['filing_url'] == book['deal']['url']]
    d = book['deal']
    assert d['shares'] == int(row['units']) and d['price'] == float(row['avg_price'])
    assert d['state'] < d['signed'] and d['market_date'] < d['signed'] and d['p_date'] == d['signed']


def test_every_outstanding_preferred_has_a_rate(book, monkeypatch):
    for f in book['firms'].values():
        assert {t for t, v in f['weeks'][-1]['prefs'].items() if v} <= set(f['rates'])
    monkeypatch.setitem(playbook.RATES, 'BMNR', {})
    with pytest.raises(ValueError, match='no stated dividend rate'):
        playbook.build()


def test_disclosures_cover_each_firm_and_cite_sec_filings(book):
    for r in book['disclosures']:
        assert set(r['firms']) == {'MSTR', 'BMNR', 'SBET'}
        for c in r['firms'].values():
            assert c['answer'] and c['detail'] and c['url'].startswith('https://www.sec.gov/Archives/')
    assert all(os.path.exists(os.path.join('site', p)) for p in book['pages'].values())


def test_page_copy_has_no_em_dash_or_investment_words(book):
    text = open('site/playbook.html').read() + open('site/playbook.js').read() + json.dumps(book['disclosures'], ensure_ascii=False)
    assert '—' not in text
    for word in ('undervalued', 'overvalued', 'opportunity', 'price target', 'should buy', 'should sell'):
        assert word not in text.lower()


def test_week_sources_and_same_day_preferred_prices(book):
    stated = {(r['firm'], r['week_end']): r for r in read('data/stated.csv')}
    quotes = {(r['ticker'], r['date']): float(r['close']) for r in read('data/prices.csv')}
    for ticker, firm in book['firms'].items():
        for w in firm['weeks']:
            r = stated[ticker, w['week_end']]
            assert (w['url'], w['filed']) == (r['filing_url'], r['filed'])
            assert w['price_date'] <= w['week_end']
        last = firm['weeks'][-1]
        for t in last['prefs']:
            if firm['quotes'][t]:
                day = firm['quote_dates'][t]
                assert firm['quotes'][t] == quotes[t, day] and day == max(d for k, d in quotes if k == t and d <= last['week_end'])
            else:
                assert t == 'STRE'  # the euro series has no dollar price
