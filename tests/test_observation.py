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
    assert common_dates([dict(a, week_end='2026-07-06')], 'A', sessions, age=7)
    assert common_dates([a, b], 'AB', {'A': sessions, 'B': sessions})
    with pytest.raises(ValueError, match='restated'):
        common_dates([a, dict(a, price_date='2026-07-01')], 'A', sessions)
    with pytest.raises(ValueError, match='holdings'):
        validate_snapshot([a], [a, a], [])


def test_quotes_must_match_each_leg():
    # Synthetic same-day rows. Removing even one leg must stop the comparison.
    day = '2026-12-18'
    weekly = [dict(firm=t, week_end='2026-12-20', price_date=day, p='1', s='1', q='' if t == 'SBET' else '.01', q_date='' if t == 'SBET' else day)
              for t in ('MSTR', 'BMNR', 'SBET')]
    prices = [dict(ticker=t, date=day, close='1') for t in ('MSTR','BMNR','SBET','BTC','ETH','STRC','BMNP')]
    assert validate_snapshot(weekly, weekly, prices) == [('2026-12-20', day)]
    with pytest.raises(ValueError, match='BMNP should be dated blank'):
        validate_snapshot(weekly, weekly, prices[:-1])
    undated = [dict(r, q_date='') for r in weekly]
    with pytest.raises(ValueError, match='needs its date'):
        validate_snapshot(undated, undated, prices)
    unpriced = [dict(r, q='', q_date='') for r in weekly]
    with pytest.raises(ValueError, match='should be dated'):  # a price exists, so blank is wrong
        validate_snapshot(unpriced, unpriced, prices)
    only = [p for p in prices if p['ticker'] not in ('STRC', 'BMNP')]
    assert validate_snapshot(unpriced, unpriced, only) == [('2026-12-20', day)]
    newer = [dict(p, date='2026-12-17') if p['ticker'] == 'STRC' else p for p in prices]
    with pytest.raises(ValueError, match='should be dated 2026-12-18'):
        validate_snapshot([dict(r, q_date='2026-12-17') if r['firm'] == 'MSTR' else r for r in weekly], weekly, prices + newer[5:6])
    with pytest.raises(ValueError, match='Duplicate price'):
        validate_snapshot(weekly, weekly, prices + prices[:1])
