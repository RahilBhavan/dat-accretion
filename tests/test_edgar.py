import http.client, io, urllib.error
import pytest
from dat import edgar


def fake(codes, monkeypatch):
    """urlopen that raises HTTPError for each code in turn, then returns b'ok'."""
    calls = []
    def urlopen(req, timeout):
        calls.append(req.full_url)
        if len(calls) <= len(codes):
            raise urllib.error.HTTPError(req.full_url, codes[len(calls) - 1], 'x', {}, io.BytesIO())
        return io.BytesIO(b'ok')
    monkeypatch.setattr(edgar.urllib.request, 'urlopen', urlopen)
    monkeypatch.setattr(edgar.time, 'sleep', lambda s: None)
    return calls


def test_retries_503_then_succeeds(monkeypatch):
    calls = fake([503, 429], monkeypatch)
    assert edgar.SECClient(edgar.UA).get('https://www.sec.gov/x') == b'ok'
    assert len(calls) == 3


def test_gives_up_after_backoff(monkeypatch):
    calls = fake([503] * 4, monkeypatch)
    with pytest.raises(RuntimeError, match='503'):
        edgar.SECClient(edgar.UA).get('https://www.sec.gov/x')
    assert len(calls) == 4


def test_requests_start_a_fixed_gap_apart_at_half_of_edgars_limit(monkeypatch):
    fake([], monkeypatch)
    now, waits = [100.0], []
    def sleep(s):
        waits.append(s)
        now[0] += s
    monkeypatch.setattr(edgar.time, 'monotonic', lambda: now[0])
    monkeypatch.setattr(edgar.time, 'sleep', sleep)
    c = edgar.SECClient(edgar.UA)
    for _ in range(3):
        c.get('https://www.sec.gov/x')
    assert waits == pytest.approx([c.MIN_GAP] * 2)
    assert 1 / c.MIN_GAP <= 5


class CutShort(io.BytesIO):
    length = 7  # http.client.HTTPResponse.length: Content-Length bytes still to come after a short read


class Dropped(io.BytesIO):
    def read(self, n=-1):
        raise http.client.IncompleteRead(b'par', 7)


@pytest.mark.parametrize('response, match', [(CutShort(b'par'), '7 bytes missing'), (Dropped(), 'IncompleteRead')])
def test_a_truncated_download_raises(monkeypatch, response, match):
    monkeypatch.setattr(edgar.urllib.request, 'urlopen', lambda req, timeout: response)
    with pytest.raises(RuntimeError, match=match):
        edgar.SECClient(edgar.UA).get('https://www.sec.gov/x')


def test_404_fails_at_once(monkeypatch):
    calls = fake([404], monkeypatch)
    with pytest.raises(RuntimeError, match='404'):
        edgar.SECClient(edgar.UA).get('https://www.sec.gov/x')
    assert len(calls) == 1
