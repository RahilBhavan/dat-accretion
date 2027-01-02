import pytest

from dat import closes, prices
from dat.prices import close_on_or_before, preferred

PRICES = [('2026-06-04', 'MSTR', 150.0), ('2026-06-05', 'MSTR', 151.0), ('2026-06-05', 'STRC', 99.0),
          ('2026-06-07', 'BTC', 70000.0)]


def test_close_on_or_before_weekend_uses_friday():
    assert close_on_or_before(PRICES, 'MSTR', '2026-06-07') == ('2026-06-05', 151.0)
    assert close_on_or_before([{'date': '2026-06-05', 'ticker': 'STRC', 'close': '99.0'}], 'STRC',
                              '2026-06-07') == ('2026-06-05', 99.0)
    assert close_on_or_before(PRICES, 'BTC', '2026-06-07') == ('2026-06-07', 70000.0)


def test_close_on_or_before_raises_past_7_days():
    with pytest.raises(LookupError):
        close_on_or_before(PRICES, 'MSTR', '2026-06-13')
    with pytest.raises(LookupError):
        close_on_or_before(PRICES, 'MSTR', '2026-06-03')


def test_preferred_keeps_its_own_date_and_is_never_newer_or_stale():
    rows = [('2026-06-02', 'STRC', 98.0), ('2026-06-05', 'STRC', 99.0)]
    assert preferred(rows, 'STRC', '2026-06-07', '2026-06-05') == ('2026-06-05', 99.0)
    assert preferred(rows, 'STRC', '2026-06-07', '2026-06-04') == ('2026-06-02', 98.0)  # common stock has no Friday price
    assert preferred(rows, 'STRC', '2026-06-14', '2026-06-12') == (None, None)
    assert preferred(rows, 'BMNP', '2026-06-07', '2026-06-05') == (None, None)


def test_coins_keep_saved_pool_prices_and_drop_another_vendors():
    now = prices.midnight('2026-05-27') + prices.FINAL
    saved = [dict(date='2026-05-25', ticker=t, close=c, source=s) for t, c, s in
             (('BTC', '1', 'Uniswap'), ('ETH', '2', 'Uniswap'))]
    saved += [dict(date='2026-05-26', ticker=t, close='9') for t in ('BTC', 'ETH')]  # no source: the old vendor file
    asked = []

    def marks(times):
        asked.extend(times)
        return {t: {'BTC': 5.0, 'ETH': 6.0, 'SOL': 7.0} for t in times}
    rows = prices.coins(saved, now, marks=marks)
    assert asked == [prices.midnight('2026-05-26'), prices.midnight('2026-05-27')]
    assert [r[:3] for r in rows] == [('2026-05-25', 'BTC', 1.0), ('2026-05-25', 'ETH', 2.0), ('2026-05-26', 'BTC', 5.0),
                                    ('2026-05-26', 'ETH', 6.0), ('2026-05-27', 'BTC', 5.0), ('2026-05-27', 'ETH', 6.0)]
    asked.clear()
    prices.coins(saved[:2], prices.midnight('2026-05-26') + prices.FINAL - 1, marks=marks)  # the block could still change
    assert asked == []


def test_a_source_with_no_rows_leaves_the_old_file(tmp_path):
    path = tmp_path / 'prices.csv'
    path.write_text('date,ticker,close,source\n2026-06-05,STRC,99.0,SEC\n')

    def down(url):
        raise OSError('down')
    for name, head in (('sec_closes.csv', 'date,ticker,close,settled,url\n2026-05-29,STRC,99.0,2026-06-01,u\n'),
                       ('iex_closes.csv', 'date,symbol,last,minutes_before_close\n2026-05-29,STRC,,\n')):
        (tmp_path / name).write_text(head)
    with pytest.raises(SystemExit, match='MSTR: no rows'):
        prices.main(str(tmp_path), get=down, marks=lambda times: {t: dict(BTC=1.0, ETH=1.0) for t in times},
                    now=prices.midnight('2026-06-01'))
    assert path.read_text() == 'date,ticker,close,source\n2026-06-05,STRC,99.0,SEC\n'


def test_a_saved_price_never_disappears(tmp_path):
    import shutil
    for name in ('prices.csv', 'sec_closes.csv', 'iex_closes.csv'):
        shutil.copyfile('data/' + name, tmp_path / name)
    rows = (tmp_path / 'sec_closes.csv').read_text().splitlines(keepends=True)
    (tmp_path / 'sec_closes.csv').write_text(''.join(r for r in rows if not r.startswith('2026-09-18,MSTR,')))

    def down(url):
        raise OSError('down')
    now = prices.midnight(max(r['date'] for r in prices.load() if r['ticker'] == 'BTC')) + prices.FINAL
    with pytest.raises(ValueError, match='1 saved prices would be lost'):
        prices.main(str(tmp_path), get=down, now=now)
    assert (tmp_path / 'prices.csv').read_text() == open('data/prices.csv').read()


def test_published_prices_come_only_from_the_free_sources():
    rows = prices.load()
    assert {r['source'] for r in rows} == {'SEC', 'IEX', 'Uniswap'}
    assert all((r['source'] == 'Uniswap') == (r['ticker'] in prices.COINS) for r in rows)
    book = closes.book('data')
    for r in rows:
        if r['ticker'] in prices.STOCKS:
            assert book[r['date'], r['ticker']] == (float(r['close']), r['source'])
