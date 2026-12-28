import pytest
from dat.observation import common_dates, validate_snapshot


def test_irregular_holiday_and_restatement():
    # Synthetic calendar: Friday closed, Thursday close is valid through Sunday.
    a = dict(firm='A', week_end='2026-07-05', price_date='2026-07-02')
    b = dict(a, firm='B')
    sessions = {'2026-07-02'}
    assert common_dates([a, b], 'AB', sessions) == [('2026-07-05', '2026-07-02')]
    assert not common_dates([a, b], 'ABC', sessions)
    assert not common_dates([a, b], 'AB', sessions | {'2026-07-03'})
    assert not common_dates([a], 'A', set())
    assert not common_dates([dict(a, week_end='2026-07-06')], 'A', sessions)
    with pytest.raises(ValueError, match='restated'):
        common_dates([a, dict(a, price_date='2026-07-01')], 'A', sessions)
    with pytest.raises(ValueError, match='holdings'):
        validate_snapshot([a], [a, a], [])


def test_frozen_rotation_inputs():
    import csv
    from pathlib import Path

    with (Path(__file__).parents[1] / 'site' / 'rotation.csv').open() as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 6
    for row in rows:
        number = lambda field: float(row[field])
        value = (number('coins') * number('coin_usd') + number('usd_assets_usd')
                 - number('debt_usd') - number('preferred_claims_usd'))
        per_share = value / number('diluted_shares')
        assert round(number('common_usd') / per_share, 6) == number('market_multiple')
        assert per_share / number('coin_usd') == pytest.approx(number('net_coins_per_share'), abs=1e-11)
        if row['preferred']:
            assert number('threshold_usd') == pytest.approx(number('market_multiple') * 100)
    latest = {row['common']: int(row['diluted_shares']) for row in rows if row['holdings_date'] > '2026-06-28'}
    assert latest == {
        'MSTR': 402_714_357 + 19_640_250 + 28_349_966 + 3_872_240,
        'BMNR': 626_451_021 - 10_266_000 + 3_948_098 + 240_441,
        'SBET': 217_267_066 + 2_808_262 + 1_462_007,
    }


def test_quotes_must_match_each_leg():
    # Synthetic same-day rows. Removing even one leg must stop the comparison.
    day = '2026-12-18'
    weekly = [dict(firm=t, week_end='2026-12-20', price_date=day, p='1', s='1', q='.01')
              for t in ('MSTR', 'BMNR', 'SBET')]
    prices = [dict(ticker=t, date=day, close='1') for t in ('MSTR','BMNR','SBET','BTC','ETH','STRC','BMNP')]
    assert validate_snapshot(weekly, weekly, prices) == [('2026-12-20', day)]
    with pytest.raises(ValueError, match='BMNP'):
        validate_snapshot(weekly, weekly, prices[:-1])
    with pytest.raises(ValueError, match='Duplicate price'):
        validate_snapshot(weekly, weekly, prices + prices[:1])
