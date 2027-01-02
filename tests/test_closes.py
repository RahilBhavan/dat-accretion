"""The SEC and IEX price files. Synthetic zips follow the SEC's published layout."""
import csv
import io
from zipfile import ZipFile

import pytest

from dat import closes, iex

URL = 'https://www.sec.gov/files/data/fails-deliver-data/cnsfails202612a.zip'
HEAD = 'SETTLEMENT DATE|CUSIP|SYMBOL|QUANTITY (FAILS)|DESCRIPTION|PRICE'


def archive(*lines, head=HEAD, days=range(1, 10)):
    """A file covering several settlement dates, with one unlisted symbol on each."""
    fill = [f'202612{d:02}|X|ZZZ|1|OTHER|1.00' for d in days]
    out = io.BytesIO()
    with ZipFile(out, 'w') as z:
        z.writestr('cnsfails202612a.txt', '\n'.join([head, *fill, *lines, 'Trailer record count 99']))
    return out.getvalue()


def test_a_price_belongs_to_the_session_before_settlement():
    rows = closes.sec_rows(archive('20261207|X|MSTR|10|STRATEGY|60.10', '20261127|X|STRC|10|STRATEGY|98.00',
                                   '20261208|X|BMNP|10|BITMINE|.'), URL)
    assert [(r['date'], r['ticker'], r['close']) for r in rows] == [
        ('2026-11-25', 'STRC', '98.00'),  # Thanksgiving is skipped
        ('2026-12-04', 'MSTR', '60.10')]  # Monday settlement gives Friday's close. '.' means no price


@pytest.mark.parametrize('data, match', [
    (archive(head='DATE|SYMBOL|PRICE'), 'header'), (archive(days=[1, 2]), 'settlement dates'),
    (archive('20261207|X|MSTR|10|A|60', '20261207|X|MSTR|10|A|61'), 'two rows'), (archive('20261207|X|MSTR|1|A|-5'), 'price')])
def test_a_changed_layout_stops(data, match):
    with pytest.raises(ValueError, match=match):
        closes.sec_rows(data, URL)


def test_update_reads_each_posted_file_once(tmp_path):
    page = b'<a href="/files/data/fails-deliver-data/cnsfails202612a.zip">x</a><a href="/files/data/fails-deliver-data/cnsfails202503b.zip">old</a>'
    asked = []

    def get(url):
        asked.append(url)
        return page if url == closes.PAGE else archive('20261207|X|MSTR|10|STRATEGY|60.10')
    assert closes.update(str(tmp_path), get) == 1 and closes.update(str(tmp_path), get) == 0
    assert asked == [closes.PAGE, URL, closes.PAGE]


def write(path, fields, rows):
    with open(path, 'w', newline='') as f:
        w = csv.DictWriter(f, fields)
        w.writeheader()
        w.writerows(rows)


def test_sec_replaces_iex_except_under_a_dollar_and_old_iex_trades_are_dropped(tmp_path):
    trade = lambda day, t, last, age: dict.fromkeys(iex.FIELDS, '') | dict(date=day, symbol=t, last=last, minutes_before_close=age)
    write(tmp_path / 'iex_closes.csv', iex.FIELDS, [
        trade('2026-12-23', 'MSTR', 61.39, 0.0), trade('2026-12-23', 'UPXI', .2897, .2), trade('2026-12-23', 'STRF', 94.07, 153.3),
        trade('2026-12-23', 'BMNR', 13.25, 2.0), trade('2026-12-23', 'BMNP', '', '')])
    write(tmp_path / 'sec_closes.csv', closes.FIELDS, [
        dict(date='2026-12-23', ticker=t, close=c, settled='2026-12-24', url=URL) for t, c in (('MSTR', '61.41'), ('UPXI', '0.29'))])
    assert closes.book(str(tmp_path)) == {
        ('2026-12-23', 'MSTR'): (61.41, 'SEC'), ('2026-12-23', 'UPXI'): (.2897, 'IEX'), ('2026-12-23', 'BMNR'): (13.25, 'IEX')}


def test_saved_sec_closes_are_dated_by_the_rule_and_cite_their_file():
    rows = closes.read('data/sec_closes.csv')
    assert len(rows) > 3000 and len({(r['date'], r['ticker']) for r in rows}) == len(rows)
    for r in rows:
        assert r['ticker'] in closes.LISTED and float(r['close']) > 0
        assert r['date'] == closes.previous_session(r['settled'])
        half = r['url'].split('cnsfails')[1][:7]
        assert r['url'].startswith('https://www.sec.gov/files/data/') and half[:6] == r['settled'][:7].replace('-', '')


def test_each_split_matches_the_as_traded_price_change():
    """The factor must be the power-of-two closest explanation of the jump between the SEC's closes around the split."""
    traded = {}
    for r in closes.read('data/sec_closes.csv'):
        traded.setdefault(r['ticker'], []).append((r['date'], float(r['close'])))
    for ticker, splits in closes.SPLITS.items():
        for day, factor in splits:
            before = [p for d, p in traded[ticker] if d < day][-1]
            after = [p for d, p in traded[ticker] if d >= day][0]
            assert .5 < after / (before * factor) < 2, (ticker, day)
    assert closes.jumps(closes.book('data')) == []


def test_an_unlisted_split_is_reported():
    assert closes.jumps({('2026-12-01', 'MSTR'): (60.0, 'SEC'), ('2026-12-02', 'MSTR'): (600.0, 'SEC')}) == [
        ('MSTR', '2026-12-01', 60.0, '2026-12-02', 600.0)]


def test_a_missing_source_file_stops_the_build(tmp_path):
    write(tmp_path / 'sec_closes.csv', closes.FIELDS, [dict(date='2026-12-23', ticker='MSTR', close='61.41', settled='2026-12-24', url=URL)])
    with pytest.raises(ValueError, match='iex_closes.csv is missing'):
        closes.book(str(tmp_path))


def test_split_alarm_reaches_across_a_gap():
    assert closes.jumps({('2026-12-18', 'MSTR'): (10.0, 'SEC'), ('2026-12-29', 'MSTR'): (100.0, 'IEX')})


def test_trades_outside_the_last_two_minutes_are_dropped(tmp_path):
    day = iex.date(2026, 12, 24)
    close = iex.close_time(day).timestamp()
    summary = '{"packets":1,"messages":1,"first_ns":1,"last_ns":%d}\n' % int((close + 1) * 1e9)
    def row(seconds):
        line = '{"symbol":"MSTR","volume":5,"trades":1,"last":61.39,"last_ns":%d,"last_size":100}\n' % (int(close) * 10**9 - round(seconds * 1e9))
        return next(iex.rows(day, line + summary))
    write(tmp_path / 'sec_closes.csv', closes.FIELDS, [dict(date='2026-12-01', ticker='MSTR', close='61.41', settled='2026-12-02', url=URL)])
    for seconds, kept in ((0, True), (120, True), (120.01, False)):
        write(tmp_path / 'iex_closes.csv', iex.FIELDS, [row(seconds)])
        assert (('2026-12-24', 'MSTR') in closes.book(str(tmp_path))) == kept, seconds
    for seconds in (-.001, -86_400):
        with pytest.raises(RuntimeError, match='after the close'):
            row(seconds)
    write(tmp_path / 'iex_closes.csv', iex.FIELDS, [dict.fromkeys(iex.FIELDS, '') | dict(date='2026-12-24', symbol='MSTR', last=1, minutes_before_close=-.001)])
    assert ('2026-12-24', 'MSTR') not in closes.book(str(tmp_path))


def pcap(*trades):
    """A synthetic pcapng stream holding one TOPS 1.6 packet per (ns, flags, symbol, size, price, id)."""
    import struct
    out = b''
    for seq, (ns, flags, symbol, size, price, ident) in enumerate(trades, 1):
        message = struct.pack('<cBq8sIqq', b'T', flags, ns, symbol.ljust(8).encode(), size, round(price * 1e4), ident)
        body = struct.pack('<H', len(message)) + message
        tp = struct.pack('<BBHIIHHqqq', 1, 0, 0x8003, 1, 1, len(body), 1, 0, seq, ns)
        ip = bytes([0x45]) + bytes(8) + bytes([17]) + bytes(10) + bytes(8)  # IPv4 header, then the UDP header
        packet = bytes(12) + b'\x08\x00' + ip + tp + body
        pad = packet + bytes(-len(packet) % 4)
        size_ = 32 + len(pad)
        out += struct.pack('<II', 6, size_) + struct.pack('<IIIII', 0, 0, 0, len(packet), len(packet)) + pad + struct.pack('<I', size_)
    return out


def test_the_collector_picks_the_last_round_lot_at_or_before_the_bell(tmp_path):
    import json
    import shutil
    import subprocess
    if not shutil.which('gcc'):
        pytest.skip('needs gcc')
    bell, ext, odd = 1_000_000_000_000, 0x40, 0x20
    stream = pcap((bell - 9, 0, 'MSTR', 100, 61.10, 1), (bell, 0, 'MSTR', 100, 61.39, 2), (bell, odd, 'MSTR', 5, 61.38, 3),
                  (bell + 1, 0, 'MSTR', 100, 99.0, 4), (bell + 2, ext, 'MSTR', 100, 98.0, 5), (bell + 3, 0, 'STRC', 100, 97.0, 6))
    out = subprocess.run([iex.build(), str(bell), 'MSTR', 'STRC'], input=stream, capture_output=True, check=True).stdout
    mstr, strc, _ = map(json.loads, out.splitlines())
    assert (mstr['last'], mstr['last_ns'], mstr['odd_last']) == (61.39, bell, 61.38)
    assert 'last' not in strc  # its only trade came after the bell


def test_iex_rows_need_a_complete_day():
    day = iex.date(2026, 12, 23)
    close = iex.close_time(day).timestamp()
    line = '{"symbol":"MSTR","volume":5,"trades":1,"last":61.39,"last_ns":%d,"last_size":100}\n' % int((close - 60) * 1e9)
    summary = '{"packets":1,"messages":1,"first_ns":1,"last_ns":%d}\n'
    row, = iex.rows(day, line + summary % int((close + 1) * 1e9))
    assert (row['last'], row['minutes_before_close']) == (61.39, '1.000000')
    with pytest.raises(RuntimeError, match='before the close'):
        list(iex.rows(day, line + summary % int((close - 30) * 1e9)))
