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


def test_rebuild_uses_hour_ending_at_close_and_rejects_missing_prices():
    # Restrict the downloaded records to the fields read by the adapter.
    ends = [int(dt.datetime.fromisoformat(t).timestamp()) for t in PANEL['ends']]
    now = int(dt.datetime.fromisoformat(PANEL['fetched']).timestamp())
    candles = {}
    for coin, marks in PANEL['coins'].items():
        candles[coin] = []
        for t, (spot, later) in zip(ends, marks, strict=True):
            midnight = t - t % 86400 + 86400
            for stamp, close in ((t, spot), (midnight, later)):
                # Synthetic flat OHLC wrapper for the real close, with one unit of test volume.
                candles[coin].append([stamp - 3600, close, close, close, close, 1])

    def get(url):
        if 'coinbase' in url:
            return candles[url.split('/')[-2].split('-')[0]]
        ticker = url.split('/')[-1].split('?')[0]
        meta = {'symbol': ticker, 'currency': 'USD', 'tradingPeriods': [[{'end': t}] for t in ends]}
        quote = {'close': PANEL['stocks'][ticker]}
        return {'chart': {'result': [{'meta': meta, 'timestamp': ends, 'indicators': {'quote': [quote]}}]}}

    assert trader.build(get, now) == PANEL
    candles['BTC'].pop(-2)
    with pytest.raises(KeyError):
        trader.build(get, now)


def test_failed_refresh_preserves_prior_file(tmp_path, monkeypatch):
    path = tmp_path / 'panel.json'
    path.write_text(json.dumps(PANEL))
    monkeypatch.setattr(trader, 'build', lambda: {'days': PANEL['days'][:-1]})
    with pytest.raises(ValueError, match='newer'):
        trader.refresh(path)
    assert json.loads(path.read_text()) == PANEL


def test_unchanged_market_does_not_trigger_a_release(tmp_path, monkeypatch):
    path = tmp_path / 'panel.json'
    original = json.dumps(PANEL)
    path.write_text(original)
    monkeypatch.setattr(trader, 'build', lambda: dict(PANEL, fetched='later'))
    trader.refresh(path)
    assert path.read_text() == original
