"""Verify the saved market panel and repeat the adapter on its real close timestamps."""
import datetime as dt
import json
import math
from pathlib import Path

import pytest

from dat import trader

PANEL = json.loads(Path('site/trader-prices.json').read_text())
MARKS = {}
for i, end in enumerate(PANEL['ends']):
    t = trader.unix(end)
    for k, at in enumerate((t, t - t % 86400 + 86400)):
        MARKS[at] = {coin: series[i][k] for coin, series in PANEL['coins'].items()}
NOW = trader.unix(PANEL['fetched'])


def test_clock_and_coverage():
    days = PANEL['days']
    assert days == sorted(set(days)) and len(days) == trader.SESSIONS
    assert PANEL['stocks'].keys() == PANEL['origin'].keys() == trader.COINS.keys()
    assert set(PANEL['coins']) == set(trader.COINS.values())
    for d, t in zip(days, PANEL['ends'], strict=True):
        end = dt.datetime.fromisoformat(t).astimezone(trader.NY)
        assert end.date().isoformat() == d and end.hour in (13, 16) and not end.minute
    for ticker, row in PANEL['stocks'].items():
        codes = PANEL['origin'][ticker]
        assert len(row) == len(codes) == len(days)
        for price, code in zip(row, codes):  # a gap is a null with its own code, never a filled price
            assert (price is None) == (code == '-') and code in '-SI' and (price is None or price > 0 and math.isfinite(price))
    for marks in PANEL['coins'].values():
        assert len(marks) == len(days)
        assert all(x > 0 and math.isfinite(x) for pair in marks for x in pair)


def test_rebuild_matches_the_saved_panel_and_rejects_a_missing_coin_price():
    assert trader.build('data', NOW, marks=lambda wanted: {t: MARKS[t] for t in wanted}) == PANEL
    with pytest.raises(KeyError):
        trader.build('data', NOW, marks=lambda wanted: {t: MARKS[t] for t in wanted[:-1]})


def test_saved_coin_prices_are_reused_only_for_the_same_source_and_close():
    asked = []

    def marks(wanted):
        asked.append(len(wanted))
        return {t: MARKS[t] for t in wanted}
    assert trader.build('data', NOW, prior=PANEL, marks=marks) == PANEL
    trader.build('data', NOW, prior=dict(PANEL, coinSource='another source'), marks=marks)
    moved = dict(PANEL, ends=[*PANEL['ends'][:-1], PANEL['ends'][-1].replace('T21', 'T18')])  # an early close
    trader.build('data', NOW, prior=moved, marks=marks)
    assert asked == [0, 2 * trader.SESSIONS, 2]


def test_early_closes_match_the_holiday_calendar():
    for day in trader.EARLY:
        assert dt.datetime.fromtimestamp(trader.session_end(day), trader.NY).hour == 13
    clock = trader.sessions('2026-11-27', 3)
    assert list(clock) == ['2026-11-24', '2026-11-25', '2026-11-27']


def test_failed_refresh_preserves_prior_file(tmp_path, monkeypatch):
    path = tmp_path / 'panel.json'
    path.write_text(json.dumps(PANEL))
    monkeypatch.setattr(trader, 'build', lambda prior: {'days': PANEL['days'][:-1], 'stockSource': PANEL['stockSource']})
    with pytest.raises(ValueError, match='newer'):
        trader.refresh(path)
    assert json.loads(path.read_text()) == PANEL


def test_unchanged_market_does_not_trigger_a_release(tmp_path, monkeypatch):
    path = tmp_path / 'panel.json'
    original = json.dumps(PANEL)
    path.write_text(original)
    monkeypatch.setattr(trader, 'build', lambda prior: dict(PANEL, fetched='later'))
    trader.refresh(path)
    assert path.read_text() == original
