"""Archive regressions use actual filed rows, including the 2022 BTC sale and cumulative reports."""
import pytest
from dat import history, history_site


def test_quarter_roll_and_cash_provenance():
    periods = history.read('history_quarters.csv')
    expected = [f'{year}-{end}' for year in range(2020, 2027) for end in ('03-31', '06-30', '09-30', '12-31')]
    assert [q['period'] for q in periods] == expected[2:-1]
    prior = 0
    for q in periods:
        held = prior + int(q['bought']) - int(q['sold'])
        assert int(q['held']) - held == int(q['rounding']) == 0
        assert int(q['cash_usd']) > 0
        prior = held
    assert prior == 847666
    flows = history.read('history_cash.csv')
    assert {r['period'] for r in flows} == set(expected[2:-1])
    for r in flows:
        assert (int(r['usd']) > 0) == r['category'].startswith('proceeds')
        assert bool(r['prior_url']) == (not r['period'].endswith('03-31'))
    assert not any('convertible senior notes' in r['category'] and r['category'].startswith('proceeds')
                   and r['period'] == '2021-12-31' for r in flows)


def test_event_roll_including_overlap_and_gaps():
    rows = history.read('history_events.csv')
    periods = history.read('history_quarters.csv')
    history.reconcile(rows, periods)
    assert [r['difference'] for r in rows if r['gap_period']] == [29646, 19452, 13006, 32]
    assert next(r['change'] for r in rows if r['filed'] == '2021-09-13' and r['action'] == 'BTC') == 5050
    assert any(r['change'] == -704 for r in rows)
    assert rows[-1]['held'] == '843738'
    with pytest.raises(ValueError, match='Unexplained'):
        history.reconcile(rows[1:], periods)


def test_every_source_and_page_link():
    sources = history.read('history_sources.csv')
    urls = {r[k] for r in sources for k in ('url', 'exhibit') if r[k]}
    assert all(u.startswith('https://www.sec.gov/Archives/edgar/data/1050446/') for u in urls)
    page = history_site.render()
    for name in ('quarters', 'cash', 'events'):
        for r in history.read('history_' + name + '.csv'):
            assert r['filing_url'] in urls and r['filing_url'] in page
            for k in ('prior_url', 'gap_url'):
                if r.get(k):
                    assert r[k] in urls and r[k] in page
    assert '21,454' in page and '843,738' in page
    assert all(f'id="y{y}"' in page for y in range(2020, 2027))
    assert 'history.html' in open('site/index.html').read()


def test_statement_reader_rejects_missing_financing_row():
    # Filed amounts in thousands from 2020 Q3. Omit treasury stock to exercise the subtotal guard.
    q = history.read('history_sources.csv')[5]
    statement = [['2020'], ['Financing activities:'], ['Proceeds from sale of class A common stock under exercise of employee stock options', '3,616'],
                 ['Net cash used in financing activities', '(118,864)']]
    blocks = [('table', [['Cash and cash equivalents', '52,653']]), ('table', statement + [['']] * 12)]
    with pytest.raises(ValueError, match='do not sum'):
        history.statements(q, blocks)
