"""Synthetic failure cases and frozen examples for publication controls."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import shutil
import pytest

from dat import balances, build_site, capital, engine, memo, observation, receipt, refresh, research


def test_check_bound_to_files_and_age(tmp_path):
    path = tmp_path / 'weekly.csv'
    path.write_text('original')
    now = datetime.now(timezone.utc)
    check = dict(status='pass', checks=[dict(ok=True)], inputs_sha256=receipt.digest(tmp_path), run_at=now.isoformat())
    receipt.verify(check, tmp_path, now)
    for h in (-1, 37):
        with pytest.raises(ValueError):
            receipt.verify(check, tmp_path, now + timedelta(hours=h))
    path.write_text('changed')
    with pytest.raises(ValueError, match='does not cover'):
        receipt.verify(check, tmp_path, now)


@pytest.mark.parametrize('field', ['n', 'm'])
def test_altered_metric(field):
    row = dict(firm='MSTR', week_end='2026-12-20', m=1.041740, n=.015)
    row[field] = .8
    with pytest.raises(ValueError, match='inconsistent'):
        observation.validate_metrics(row, dict(mnav=1.04174, n=.015))


def test_missing_market_day():
    weekly, stated, prices = [balances.read('data/' + name + '.csv') for name in ('weekly','stated','prices')]
    assert observation.session('2026-07-05') == '2026-07-02'
    for r in weekly:
        if r['price_date'] == '2026-12-18':
            r['price_date'] = '2026-12-17'
    with pytest.raises(ValueError, match='stale'):
        observation.validate_snapshot(weekly, stated, [r for r in prices if r['date'] != '2026-12-18'])


def test_quoted_sample_and_equality():
    rows = [r for r in balances.read('data/weekly.csv') if r['week_end'] <= '2026-12-20']
    c = build_site.counts(rows)
    assert c['BMNR'][:2] == (10, 27)
    assert c['below']['BMNR'] == 17
    rows.append(dict(firm='BMNR',week_end='2026-12-27',q='1',m='1'))
    c = build_site.counts(rows)
    assert c['BMNR'][:2] == (10, 28)
    assert (c['equal']['BMNR'], c['above']['BMNR']) == (1,10)
    assert c['below']['BMNR'] == 17


def test_staking_refit_hits_anchors_and_preserves_october_direction():
    path = balances.staking_sensitivity()
    for day in ('2026-05-31', '2026-07-12', '2026-08-30','2026-11-08'):
        assert abs(path[day]) < 1e-10
    assert .996660 * (1-path['2026-10-11']) == pytest.approx(.997243, abs=5e-7)
    assert '2026-10-11' not in memo.bias_flips(balances.read('data/weekly.csv'), path)
    assert memo.bias_flips([dict(firm='BMNR',week_end='2026-12-27',m='.99',q='1')], {'2026-12-27':-.02})


def test_amendment_review_is_accession_specific():
    amend = dict(form='10-Q/A',period='2026-06-30',accession='test-one')
    assert refresh.newer([amend], amend['period'], {'test-two'}) == [amend]
    assert refresh.newer([amend], amend['period'], {'test-one'}) == []


def test_zero_move_and_offset():
    assert engine.residual_test(0,0,0)[0]
    assert not engine.residual_test(1,0,.1)[0]
    assert engine.residual_test(.05,0,.1)[0]


def test_pilot_uses_available_inputs_and_skips_missing_session(tmp_path):
    cases = list(research.pilot('data'))
    assert len(cases) == 6
    assert sum(x['change_bp']>0 for x in cases) == 3
    assert all(x['accepted_utc'] < x['signal_utc'] and x['session'] > x['accepted_utc'][:10] for x in cases)
    for x in cases:
        assert (x['next_pref'] > x['net_line']) == (x['scenario_eth'] > x['hold_eth'])
    for name in ('stated','actions','acceptance'):
        shutil.copyfile(f'data/{name}.csv',tmp_path/f'{name}.csv')
    (tmp_path/'prices.csv').write_text(''.join(s for s in Path('data/prices.csv').read_text().splitlines(True)
                                              if not s.startswith('2026-11-17,BMNP,')))
    altered = list(research.pilot(tmp_path))
    assert altered[0]['decision'] == 'missing input'
    assert cases[1:] == altered[1:]


def test_order_sensitivity_and_next_quarter():
    rows = list(research.order_effects('data'))
    assert any(r['period']=='2026-12-20' and r['ticker']=='STRC' and r['difference_usd']==-608980.66 for r in rows)
    assert capital.periods([dict(period=x) for x in ('2026-09-30','2026-12-31','2026-06-30')]) == ['2026-12-31','2026-09-30']


def test_first_observation_is_not_backfilled(tmp_path):
    from dat.timeliness import observe, due
    assert due('2026-12-24') == '2026-12-28'
    records = [('MSTR','01-23','2026-12-24','2026-12-24T21:00:00Z')]
    public = dict(weeks=[],behind=[])
    log = tmp_path/'latency.jsonl'
    now = datetime(2026,12,28,18,tzinfo=timezone.utc)
    assert list(observe(log,records,[],public,now))[0]['status']=='pending'
    public['weeks'].append(dict(firm='MSTR',filing_urls=['https://example.org/0123/doc']))
    late = list(observe(log,records,[],public,now+timedelta(days=1)))[0]
    assert late['first_visible'].startswith('2026-12-29') and late['status']=='unverified'


def test_staging_preserves_filing_words():
    import re
    from dat.stage import accessible
    for p in Path('site/filings').glob('*.html'):
        before = p.read_text()
        after = accessible(before, 'filings/'+p.name)
        assert re.sub('<[^>]*>', '', before) == re.sub('<[^>]*>', '', after)
        assert '<div class="tbl">' not in after
        assert accessible(after, 'filings/'+p.name) == after


def test_daily_calendar_reports_missing_instrument():
    from dat.daily import coverage
    from datetime import date
    book = {'2026-12-24': {'BMNR': 10, 'BMNP': 90}}
    result = coverage(book, 'BMNR', dict(pref='BMNP',coin='ETH'),'2026-12-23',date(2026,12,27))
    assert '2026-12-24 ETH' in result and '1 incomplete' in result


def test_price_correction_vs_append():
    old = 'date,ticker,close\n2026-12-18,BMNP,96\n'
    assert not refresh.corrections(old, old+'2026-12-21,BMNP,95.96\n')
    assert refresh.corrections(old, old.replace(',96', ',95'))
    assert refresh.corrections(old, old+'2026-12-17,BMNP,95.96\n')
    assert refresh.corrections(old, old.splitlines()[0])
