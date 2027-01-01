"""Synthetic submissions for timing and error cases that a frozen SEC index cannot exercise."""
import json
from unittest.mock import Mock

import pytest
from dat import edgar, refresh


PERIOD = '2026-09-30'


def index(*rows):
    keys = ('form', 'filingDate', 'reportDate', 'accessionNumber', 'primaryDocument', 'items')
    recent = {key: [] for key in keys}
    for form, filed, period, accession in rows:
        for key, value in zip(keys, (form, filed, period, accession, 'test.htm', ''), strict=True):
            recent[key].append(value)
    return json.dumps({'filings': {'recent': recent}}).encode()


def test_only_held_issuer_skips_the_annual_read(monkeypatch):
    monkeypatch.setattr(refresh, 'ANCHORS', [('A', 1, PERIOD), ('B', 2, PERIOD)])
    get = Mock(side_effect=[
        index(('10-K/A', PERIOD, PERIOD, 'test-k'),
              ('10-Q', '2027-02-01', '2026-12-31', 'test-next'),
              ('10-Q/A', '2026-10-01', PERIOD, 'test-q'),
              ('10-Q', '2026-10-01', PERIOD, 'test-original'),
              ('10-K/A', '2026-09-29', PERIOD, 'test-before-since')),
        index(),
        index(('10-K', '2027-02-01', '2026-12-31', 'test-b')),
    ])
    monkeypatch.setattr(edgar.client, 'get', get)
    assert [(firm, f['accession']) for firm, f in refresh.reanchor_filings()] == [
        ('A', 'test-q'), ('A', 'test-next'), ('B', 'test-b')]
    assert [call.args[0] for call in get.call_args_list] == [
        'https://data.sec.gov/submissions/CIK0000000001.json',
        'https://data.sec.gov/submissions/CIK0000000002.json',
        'https://data.sec.gov/submissions/CIK0000000002.json']


def test_late_annual_amendment_holds_the_current_run(monkeypatch):
    monkeypatch.setattr(refresh, 'ANCHORS', [('A', 1, PERIOD)])
    q = ('10-Q/A', PERIOD, PERIOD, 'test-q')
    k = ('10-K/A', PERIOD, PERIOD, 'test-k')
    get = Mock(side_effect=[index(), index(q), index(), index(k)])
    monkeypatch.setattr(edgar.client, 'get', get)
    assert edgar.filings('0000000001', '10-Q') == []  # earlier parser observation
    [(_, first)] = refresh.reanchor_filings()
    assert first['form'] == '10-Q/A'
    first['form'] = 'changed'
    assert [f['form'] for _, f in refresh.reanchor_filings()] == ['10-K/A']


@pytest.mark.parametrize('failure, error', [
    (RuntimeError('SEC access failed'), RuntimeError),
    (b'{', json.JSONDecodeError),
    (b'{}', KeyError),
    (b'{"filings":{"recent":{"form":["10-K"],"filingDate":[]}}}', IndexError),
])
def test_failed_reanchor_never_reuses_an_earlier_response(monkeypatch, failure, error):
    monkeypatch.setattr(refresh, 'ANCHORS', [('A', 1, PERIOD)])
    get = Mock(side_effect=[index(), index(), index(), failure, index(), index(('10-K/A', PERIOD, PERIOD, 'test-k'))])
    monkeypatch.setattr(edgar.client, 'get', get)
    assert refresh.reanchor_filings() == []
    with pytest.raises(error):
        refresh.reanchor_filings()
    [(_, filing)] = refresh.reanchor_filings()
    assert filing['url'] == 'https://www.sec.gov/Archives/edgar/data/1/testk/test.htm'
