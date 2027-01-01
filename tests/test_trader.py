"""Verify the saved market panel and repeat the adapter on its real close timestamps."""
import datetime as dt
import json
import math
from pathlib import Path

import pytest

from dat import trader

PANEL = json.loads(Path('site/trader-prices.json').read_text())


def test_clock_and_coverage():
    days = PANEL['days']
    assert days == sorted(set(days)) and len(days) == 180
    assert PANEL['stocks'].keys() == trader.COINS.keys()
    assert set(PANEL['coins']) == set(trader.COINS.values())
    for d, t in zip(days, PANEL['ends'], strict=True):
        end = dt.datetime.fromisoformat(t).astimezone(trader.NY)
        assert end.date().isoformat() == d and end.hour in (13, 16) and not end.minute
    for closes in PANEL['stocks'].values():
        assert len(closes) == len(days) and all(x > 0 and math.isfinite(x) for x in closes)
    for marks in PANEL['coins'].values():
        assert len(marks) == len(days)
        assert all(x > 0 and math.isfinite(x) for pair in marks for x in pair)


def saved_feed():
    ends = [trader.unix(t) for t in PANEL['ends']]

    def get(url):
        ticker = url.split('/')[-1].split('?')[0]
        meta = {'symbol': ticker, 'currency': 'USD', 'tradingPeriods': [[{'end': t}] for t in ends]}
        quote = {'close': PANEL['stocks'][ticker]}
        return {'chart': {'result': [{'meta': meta, 'timestamp': ends, 'indicators': {'quote': [quote]}}]}}
    times = {}
    for i, t in enumerate(ends):
        for k, at in enumerate((t, t - t % 86400 + 86400)):
            times[at] = {coin: series[i][k] for coin, series in PANEL['coins'].items()}
    return get, trader.unix(PANEL['fetched']), times


def test_rebuild_matches_the_saved_panel_and_rejects_a_missing_price():
    get, now, times = saved_feed()
    assert trader.build(get, now, marks=lambda wanted: {t: times[t] for t in wanted}) == PANEL
    with pytest.raises(KeyError):
        trader.build(get, now, marks=lambda wanted: {t: times[t] for t in wanted[:-1]})


def test_saved_coin_prices_are_reused_only_for_the_same_source_and_close():
    get, now, times = saved_feed()
    asked = []

    def marks(wanted):
        asked.append(len(wanted))
        return {t: times[t] for t in wanted}
    assert trader.build(get, now, prior=PANEL, marks=marks) == PANEL
    trader.build(get, now, prior=dict(PANEL, coinSource='another source'), marks=marks)
    moved = dict(PANEL, ends=[*PANEL['ends'][:-1], PANEL['ends'][-1].replace('T21', 'T18')])  # an early close
    trader.build(get, now, prior=moved, marks=marks)
    assert asked == [0, 360, 2]


def test_failed_refresh_preserves_prior_file(tmp_path, monkeypatch):
    path = tmp_path / 'panel.json'
    path.write_text(json.dumps(PANEL))
    monkeypatch.setattr(trader, 'build', lambda prior: {'days': PANEL['days'][:-1]})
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
