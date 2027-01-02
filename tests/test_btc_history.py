"""Month-end BTC from the chain: the saved file, the page built from it, and the block search."""
import csv
import importlib.util
import json
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location('btc_history', 'site-src/deployment/history.py')
history = importlib.util.module_from_spec(spec)
spec.loader.exec_module(history)


def test_the_page_holds_exactly_the_returns_of_the_saved_prices():
    rows = history.read()
    assert rows[0]['month_end'] == '2020-05-31' and {r['pools'] for r in rows} == {'v2', 'v3'}
    assert [r['month_end'] for r in rows] == [d for d, _ in history.month_ends('2020-05-01', 2**33) if d <= rows[-1]['month_end']]
    page = history.PAGE.read_text()
    assert json.loads(page[page.index('['):page.index(']') + 1]) == history.returns(rows)


def test_saved_months_agree_with_the_weekly_engines_prices():
    with open('data/prices.csv') as f:
        daily = {r['date']: float(r['close']) for r in csv.DictReader(f) if r['ticker'] == 'BTC'}
    both = [(daily[r['month_end']], float(r['usd'])) for r in history.read() if r['month_end'] in daily]
    assert len(both) >= 7 and all(a == pytest.approx(b, rel=1e-6) for a, b in both)


def test_a_missing_month_stops_the_build():
    rows = history.read()
    with pytest.raises(ValueError, match='Missing month after'):
        history.returns(rows[:5] + rows[6:])


@pytest.mark.parametrize('gaps', [[12] * 400, [1, 2, 3, 40, 5, 90, 13, 1] * 50, [300] + [3] * 399])
def test_block_search_assumes_nothing_about_spacing(gaps):
    times = [1000]
    for gap in gaps:
        times.append(times[-1] + gap)
    known = len(times) - 1, times[-1]
    for target in (times[0], times[1] - 1, times[7], times[200] + 1, times[-2], times[-1] - 1, times[-1]):
        want = max(i for i, t in enumerate(times) if t <= target)
        assert history.last_block(target, known, stamp=lambda n, rpc: times[n], rpc=None) == (want, times[want])
    with pytest.raises(ValueError, match='before the first block'):
        history.last_block(999, known, stamp=lambda n, rpc: times[n], rpc=None)
