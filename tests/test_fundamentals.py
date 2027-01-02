import json
from pathlib import Path

import pytest

from dat.backers import FIRMS
from dat.fundamentals import extract


def test_published_periods():
    data = json.loads(Path('site/fundamentals.json').read_text())
    assert set(data['companies']) == set(FIRMS)
    for t, c in data['companies'].items():
        reports = c['reports']
        assert reports
        assert [r['end'] for r in reports] == sorted({r['end'] for r in reports}, reverse=True)
        for r in reports:
            assert r['url'].startswith(f'https://www.sec.gov/Archives/edgar/data/{FIRMS[t][0]}/')
            assert r['end'] <= r['filed']
            assert r['assets'] > 0
            if r['start']:
                assert 0 < r['days'] <= 371
                assert 'operations' in r


def test_synthetic_same_period_and_accession_only():
    recent = dict(form=['10-Q'], reportDate=['2026-09-30'], filingDate=['2026-11-01'],
                  accessionNumber=['test'], primaryDocument=['example.htm'])
    row = dict(accn='test', filed='2026-11-01', end='2026-09-30', val=100)
    ytd = dict(row, start='2026-01-01', val=-20)
    q3 = dict(row, start='2026-07-01', val=40)
    tags = {'Assets': [row], 'NetCashProvidedByUsedInOperatingActivities': [q3, ytd],
            'NetIncomeLoss': [q3, dict(ytd, accn='other')], 'Liabilities': [dict(row, val=0)]}
    facts = dict(cik=1, facts={'us-gaap': {k: {'units': {'USD': v}} for k, v in tags.items()}})
    r, = extract(facts, recent, 1)
    assert r['days'] == 273 and r['operations'] == -20 and r['liabilities'] == 0
    assert 'net' not in r
    tags['Assets'].append(dict(row, val=200))
    with pytest.raises(ValueError, match='Conflicting'):
        extract(facts, recent, 1)


def test_market_context_synthetic_no_future_or_carry():
    from dat.closes import previous_session
    from dat.fundamentals import market_context
    days = ['2026-06-02']  # one later session, which must not be used
    while len(days) < 65:
        days.append(previous_session(days[-1]))
    days.reverse()
    prices = dict(zip(days, [100]*61 + [120, 90, 110, 1]))
    end = days[63]
    r = market_context(prices, {end: (1, 100)}, end)
    assert r['drawdown'] == -.25 and r['change'] == pytest.approx(.1)
    assert r['managers'] == 1 and r['units'] == 100
    assert market_context(prices, {end: (1, 100)}, '2026-04-30') == {}
    thin = {d: p for i, (d, p) in enumerate(prices.items()) if i % 3 == 0}
    assert 'change' not in market_context(thin, {}, end)  # under half the sessions
    # Two sessions of a 1% daily move, seen as one 2% move, must not read as twice the volatility.
    gap = {d: 100 * (1 + .01 * (i % 4 == 2)) for i, d in enumerate(days[:64]) if i % 2 == 0 or i == 63}
    assert market_context(gap, {}, end)['dailyVol'] < .008
