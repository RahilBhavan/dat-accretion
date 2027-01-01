"""Reconcile historical disclosures against the real weekly report."""
import pytest

from dat import build_site, weekly_notes, engine


@pytest.fixture(scope='module')
def notes():
    report = build_site.build()
    result = {}
    for row in report['weeks']:
        if note := row['evidence'].get('reconciliation'):
            assert {k: note[k] for k in ('group', 'text', 'url')} in report['notes']
            result[row['firm'], row['week_end']] = note
    return result


def test_strategy_two_information_dates(notes):
    sep = notes['MSTR', '2026-09-30']
    assert '000105044626000060' in sep['url']
    assert all(token in sep['text'] for token in ('October 5', 'November 2', '$5,917.4', '$117.4'))
    oct4 = notes['MSTR', '2026-10-04']
    assert oct4['funding_window'] == ['2026-09-28', '2026-09-30']
    assert oct4['recognition_date'] is None
    assert '000119312526413164' in oct4['url']
    assert oct4['rolled_gap_usd'] == 3_000_000
    assert oct4['quarterly_gap_usd'] == 120_400_000
    for basis in ('rolled', 'quarterly'):
        assert oct4[basis + '_open_usd'] + oct4['net_flow_usd'] + oct4[basis + '_gap_usd'] == 5_713_400_000


def test_split_footnote_cannot_be_applied_to_an_unrelated_filing():
    balances, weekly, stated, actions = engine.load('data', 'MSTR')
    states = engine.states('MSTR', balances, weekly, stated, actions)
    for row in actions:
        if row['ticker'] == 'INT_INC' and row['week_end'] == '2026-10-04':
            row['filing_url'] = 'synthetic-unrelated-filing'
    with pytest.raises(ValueError, match='STRC funding'):
        weekly_notes.strategy(states, actions)


def test_bmnp_published_net_and_comparison_are_distinct(notes):
    note = notes['BMNR', '2026-06-14']
    assert '000149315226028622' in note['url']
    assert all(amount in note['text'] for amount in ('$280 ', '$273.8 ', '$6.2 ', '$7.75 '))


def test_sharplink_order_overlay(notes):
    note = notes['SBET', '2026-06-28']
    assert note['issuance_date'] < note['purchase_window'][0]
    assert note['issuance_first_change_usd'] == 109_078.86
    assert '000149315226036620' in note['url']


def test_prior_count_dates_and_residual_scope():
    report = build_site.build()
    panel = report['eth_per_share']
    assert [step['from'] for step in panel['check']['later']][:2] == ['2026-07-09', '2026-08-31']
    for day in ('2026-07-09', '2026-08-31'):
        assert f'From the {day} count' in panel['note']
    strategy = [row for row in report['weeks'] if row['firm'] == 'MSTR' and row['value']]
    total = report['totals']['MSTR']
    since = [row for row in strategy if row['week_end'] >= total['checked_from']]
    tested = [row for row in since if row['control'] != 'report only']
    assert '2026-09-30' in {r['week_end'] for r in since if r not in tested}
    assert total['residual_since'] == pytest.approx(sum(r['value']['residual'] for r in since))
    assert total['residual_checked'] == pytest.approx(sum(r['value']['residual'] for r in tested))


def test_derived_purchase_preserves_filed_approximation():
    from dat import filings
    [row] = [r for r in build_site.read('data/actions.csv') if r['firm'] == 'SBET'
             and r['action'] == 'buy_coin' and r['week_end'] == '2026-06-28']
    [item] = build_site.week_items([row], [dict(row, dn_exact='0', q='', m='')], 1)
    assert item['basis'] == 'derived'
    assert item['usd'] == 16_110_400
    assert 'approximately $16.1 million' in item['note']
    assert item['note'] in filings.feeds([row], [])
    assert row['note'] == ''
