import datetime as dt, shutil
import pytest
import check
from dat import refresh
from dat.balances import bmnr_s_bias, read, write
from dat.build_site import behind_sentence, build


def test_steps_order():
    # prices before parse_bmnr and parse_sbet (they need ETH and SBET closes); all parsers before balances; memo
    # reads the engine's output
    assert refresh.INPUTS + refresh.MODEL + refresh.OUTPUTS == [
        'dat.parse_mstr', 'dat.prices', 'dat.parse_bmnr', 'dat.parse_sbet', 'dat.balances', 'dat.engine',
        'dat.capital_prices', 'dat.market_inputs', 'dat.memo', 'dat.supply_share', 'dat.filings', 'dat.build_site', 'dat.fundamentals']
    assert set(refresh.PARSERS) <= set(refresh.INPUTS)


def test_reanchor_watches_sharplink_after_its_q3_anchor():
    assert ('SBET', 1981535, '2026-09-30') in refresh.ANCHORS


def test_reanchor_watches_bitmine_after_its_latest_anchored_period():
    from dat.balances import BMNR_LATER, BMNR_PERIOD
    assert ('BMNR', 1829311, BMNR_PERIOD) in refresh.ANCHORS
    assert BMNR_PERIOD == max(d for d, _, _, what in BMNR_LATER if 'balance sheet' in what)  # else the hold never ends


def test_reanchor_filter_keeps_only_periods_after_the_anchor():
    fs = [{'form': '10-Q', 'period': '2026-06-30', 'url': 'q2'}, {'form': '10-Q', 'period': '2026-09-30', 'url': 'q3'}]
    assert refresh.newer(fs, '2026-06-30') == [fs[1]]


def test_bmnr_s_bias_pin():
    # method.md "BitMine S": the staking bias builds from the latest filed count. By 2026-09-20 that was the 10-K's 8/31 balance
    # sheet (about +0.43% from the 7/09 anchor before the 10-K reanchor); the 11/04 10-K cover resets it to zero at 11/08.
    b, week = bmnr_s_bias('data', '2026-09-20')
    assert week == '2026-09-20' and f'{b:.2%}' == '0.12%'
    assert bmnr_s_bias('data', '2026-08-30')[0] == 0.0 and bmnr_s_bias('data', '2026-11-08')[0] == 0.0
    assert bmnr_s_bias('data', '2026-10-25')[0] > 0


def test_bmnr_s_bias_zero_before_first_estimate():
    # weeks at or before the one holding the 7/09 anchor carry no estimate yet
    assert bmnr_s_bias('data', '2026-06-07') == (0.0, '2026-06-07')
    assert bmnr_s_bias('data', '2026-07-12')[0] == 0.0


def test_newer_8k_text():
    fs = [{'filed': '2026-09-21'}, {'filed': '2026-09-25', 'skip': 1}, {'filed': '2026-09-28'}]
    holdings = lambda f: 'skip' not in f
    assert (check.newer_8k('2026-09-20', '2026-09-21', fs, holdings)
            == '; repo at week 2026-09-20; newer 8-K filed 2026-09-28 not yet parsed')
    assert check.newer_8k('2026-09-20', '2026-09-21', fs[:2], holdings) == ''


# One firm's trouble holds back only that firm (decision O15). The parsers are stand-ins that add a week to the real
# CSVs; balances and engine are the real ones.

LAST = max(refresh.last_weeks('data')[f] for f in ('MSTR', 'BMNR'))  # the workflow runs these tests on freshly built CSVs
NEW = (dt.date.fromisoformat(LAST) + dt.timedelta(7)).isoformat()
FRIDAY = (dt.date.fromisoformat(LAST) + dt.timedelta(5)).isoformat()
URL = 'https://www.sec.gov/Archives/edgar/data/1/000000000026000001/x.htm'


@pytest.fixture
def data(tmp_path):
    d = tmp_path / 'data'
    shutil.copytree('data', d, ignore=shutil.ignore_patterns('raw'))
    (d / 'behind.csv').write_text(','.join(refresh.BEHIND_FIELDS) + '\n')
    prices = [p for p in read(d / 'prices.csv') if p['date'] < FRIDAY]
    traded = max(p['date'] for p in prices if p['ticker'] == 'MSTR' and p['date'] <= LAST)  # LAST's closes, up 0.01%
    prices += [dict(p, date=FRIDAY, close=float(p['close']) * 1.0001)
               for p in {p['ticker']: p for p in prices if p['date'] <= traded}.values()]
    write(d / 'prices.csv', ['date', 'ticker', 'close', 'source'], sorted(prices, key=lambda p: (p['date'], p['ticker'])))
    return d


def add_week(d, firm):
    """The firm's last stated week again, dated NEW, with no actions."""
    rows = read(d / 'stated.csv')
    r = dict(max((r for r in rows if r['firm'] == firm), key=lambda r: r['week_end']), week_end=NEW, filing_url=URL)
    refresh.merge_write(d / 'stated.csv', refresh.STATED_FIELDS, firm, [x for x in rows if x['firm'] == firm] + [r])
    if firm == 'BMNR':
        with open(d / 'staking.csv', 'a') as f:
            f.write(f'{NEW},2500.0\n')


def run(monkeypatch, d, parsers, reanchor=()):
    """refresh.main with stand-in parsers {module: function(d)}; the outputs only record that they ran."""
    real, ran = refresh.step, []

    def step(name, data_dir):
        ran.append(name)
        if name in refresh.MODEL:
            return real(name, data_dir)
        code = parsers.get(name, lambda d: 0)(d)
        if code:
            raise refresh.StepFailed(f'{name} exited {code}')
    monkeypatch.setattr(refresh, 'step', step)
    monkeypatch.setattr(refresh, 'reanchor_filings', lambda: list(reanchor))
    return refresh.main(str(d)), ran


def week(d, firm):
    return refresh.last_weeks(str(d))[firm]


def unreadable(d):
    raise ValueError(f"0001 ({URL}): unknown label 'During Period (1)'")


def test_nothing_held_exits_0(monkeypatch, data):
    code, ran = run(monkeypatch, data, {'dat.parse_bmnr': lambda d: add_week(d, 'BMNR')})
    assert code == 0 and week(data, 'BMNR') == NEW and read(data / 'behind.csv') == []
    assert ran == refresh.INPUTS + refresh.MODEL + refresh.OUTPUTS


def test_unreadable_filing_holds_that_firm_and_the_others_update(monkeypatch, data):
    old = [r for r in read(data / 'actions.csv') if r['firm'] == 'MSTR']
    code, ran = run(monkeypatch, data, {'dat.parse_mstr': unreadable, 'dat.parse_bmnr': lambda d: add_week(d, 'BMNR')})
    assert code == 2 and ran[-len(refresh.OUTPUTS):] == refresh.OUTPUTS
    assert week(data, 'BMNR') == NEW and week(data, 'MSTR') != NEW
    assert [r for r in read(data / 'actions.csv') if r['firm'] == 'MSTR'] == old
    [b] = read(data / 'behind.csv')
    assert (b['firm'], b['last_week'], b['filing_url']) == ('MSTR', week(data, 'MSTR'), URL)
    assert 'unknown label' in b['reason']


def test_nonzero_parser_exit_rolls_back_rows_it_already_wrote(monkeypatch, data):
    # parse_mstr writes its CSVs, then returns 1 on a holdings mismatch
    def wrote_then_failed(d):
        add_week(d, 'MSTR')
        return 1
    before = (data / 'stated.csv').read_bytes()
    code, _ = run(monkeypatch, data, {'dat.parse_mstr': wrote_then_failed})
    assert code == 2 and (data / 'stated.csv').read_bytes() == before


def test_held_bitmine_gets_its_staking_file_back(monkeypatch, data):
    before = (data / 'staking.csv').read_bytes()

    def bad(d):
        (d / 'staking.csv').write_text('week_end,eth_est\n')
        unreadable(d)
    assert run(monkeypatch, data, {'dat.parse_bmnr': bad})[0] == 2
    assert (data / 'staking.csv').read_bytes() == before


def test_new_10q_holds_its_firm_until_a_person_reanchors(monkeypatch, data):
    f = {'form': '10-Q', 'url': URL, 'period': '2026-11-30', 'filed': '2027-01-08'}
    code, _ = run(monkeypatch, data, {'dat.parse_mstr': lambda d: add_week(d, 'MSTR'),
                                      'dat.parse_bmnr': lambda d: add_week(d, 'BMNR')}, [('BMNR', f)])
    assert code == 2 and week(data, 'BMNR') != NEW and week(data, 'MSTR') == NEW
    assert read(data / 'behind.csv')[0]['reason'].startswith('reanchor needed: 10-Q')


def add_bad_reserve(d, usd):
    """Strategy's NEW week states `usd` more reserve than its filed cash flows explain."""
    rows = read(d / 'stated.csv')
    for r in rows:
        if r['firm'] == 'MSTR' and r['week_end'] == NEW:
            r['usd_reserve'] = str(int(r['usd_reserve']) + usd)
    write(d / 'stated.csv', refresh.STATED_FIELDS, rows)


def test_rows_that_fail_the_balances_check_hold_only_their_firm(monkeypatch, data):
    # both firms advance; only Strategy's reserve does not reconcile
    code, _ = run(monkeypatch, data, {'dat.parse_mstr': lambda d: add_week(d, 'MSTR') or add_bad_reserve(d, 500_000_000),
                                      'dat.parse_bmnr': lambda d: add_week(d, 'BMNR')})
    assert code == 2 and week(data, 'MSTR') != NEW and week(data, 'BMNR') == NEW
    [b] = read(data / 'behind.csv')
    assert b['firm'] == 'MSTR' and 'dat.balances exited 1' in b['reason'] and b['filing_url'] == URL
    assert NEW in {r['week_end'] for r in read(data / 'weekly.csv') if r['firm'] == 'BMNR'}


def test_model_failure_no_single_firm_explains_stops_the_run(monkeypatch, data):
    def break_prices(d):
        write(d / 'prices.csv', ['date', 'ticker', 'close'], [])
    with pytest.raises(LookupError):
        run(monkeypatch, data, {'dat.prices': break_prices, 'dat.parse_bmnr': lambda d: add_week(d, 'BMNR')})


@pytest.mark.parametrize('error', [RuntimeError('SEC access failed; no synthetic substitute: 503'), OSError('timed out')])
def test_a_source_that_is_down_stops_the_run_and_holds_nobody(monkeypatch, data, error):
    def down(d):
        raise error
    before = (data / 'behind.csv').read_bytes()
    with pytest.raises(type(error)):
        run(monkeypatch, data, {'dat.parse_mstr': down})
    assert (data / 'behind.csv').read_bytes() == before


def test_since_keeps_the_day_the_hold_started(data):
    day = lambda n: dt.date(2026, 12, n)
    refresh.write_behind(str(data), {'MSTR': 'a'}, {'MSTR': '2026-12-20'}, day(28))
    refresh.write_behind(str(data), {'MSTR': 'b'}, {'MSTR': '2026-12-20'}, day(29))
    assert [(r['since'], r['reason']) for r in read(data / 'behind.csv')] == [('2026-12-28', 'b')]
    refresh.write_behind(str(data), {'MSTR': 'b'}, {'MSTR': '2026-12-27'}, day(30))
    assert read(data / 'behind.csv')[0]['since'] == '2026-12-30'
    refresh.write_behind(str(data), {}, {}, day(31))
    assert read(data / 'behind.csv') == []


def test_held_strategy_is_not_compared_with_the_live_api_and_the_page_says_so(data):
    # This case builds the current report, without the fixture's simulated next Friday.
    shutil.copyfile('data/prices.csv', data / 'prices.csv')
    last = week(data, 'MSTR')
    refresh.write_behind(str(data), {'MSTR': f'unknown label ({URL})'}, {'MSTR': last}, dt.date(2026, 12, 28))
    rs = check.kpi(str(data))  # no network: returns before the API call
    assert len(rs) == 2 and all(r['ok'] and r['compared'].startswith('NOT COMPARED: Strategy is held') for r in rs)
    [b] = build(str(data))['behind']
    assert (b['name'], b['last_week'], b['url']) == ('Strategy', last, URL)
    assert behind_sentence(b) == f'Strategy is shown as of {last}: a later filing is not yet included.'


def test_a_stale_hold_marker_does_not_skip_the_live_comparison(monkeypatch, data):
    refresh.write_behind(str(data), {'MSTR': 'x'}, {'MSTR': '2026-06-28'}, dt.date(2026, 12, 28))

    def called(url):
        raise ConnectionError('the API was called')
    monkeypatch.setattr('dat.snapshot_kpi.get_json', called)
    with pytest.raises(ConnectionError):
        check.kpi(str(data))


def test_a_week_that_passes_the_reserve_check_but_not_the_residual_test_holds_its_firm(monkeypatch, data):
    # the reserve is off by exactly the rounding tolerance, and one bitcoin more is unexplained
    def bad(d):
        add_week(d, 'MSTR')
        rows = read(d / 'stated.csv')
        for r in rows:
            if (r['firm'], r['week_end']) == ('MSTR', NEW):
                r['usd_reserve'] = str(int(r['usd_reserve']) + int(r['usd_reserve_prec']) + int(r['usd_cash_prec']))
                r['coins'] = str(int(r['coins']) + 1)
        write(d / 'stated.csv', refresh.STATED_FIELDS, rows)
    code, _ = run(monkeypatch, data, {'dat.parse_mstr': bad, 'dat.parse_bmnr': lambda d: add_week(d, 'BMNR')})
    assert code == 2 and week(data, 'MSTR') != NEW and week(data, 'BMNR') == NEW
    assert 'dat.engine exited 1' in read(data / 'behind.csv')[0]['reason']


def test_a_bitmine_release_without_staking_figures_holds_bitmine(monkeypatch, data):
    def no_staking(d):
        before = (d / 'staking.csv').read_bytes()
        add_week(d, 'BMNR')
        (d / 'staking.csv').write_bytes(before)
    code, _ = run(monkeypatch, data, {'dat.parse_mstr': lambda d: add_week(d, 'MSTR'), 'dat.parse_bmnr': no_staking})
    assert code == 2 and week(data, 'BMNR') != NEW and week(data, 'MSTR') == NEW
    assert 'no staking estimate' in read(data / 'behind.csv')[0]['reason']


def test_a_missing_latest_close_stops_the_run(monkeypatch, data):
    def drop_bmnr(d):
        write(d / 'prices.csv', ['date', 'ticker', 'close', 'source'],
              [p for p in read(d / 'prices.csv') if p['ticker'] != 'BMNR' or p['date'] < LAST])
    with pytest.raises(LookupError, match='no close'):
        run(monkeypatch, data, {'dat.prices': drop_bmnr, 'dat.parse_bmnr': lambda d: add_week(d, 'BMNR')})


def test_a_held_firm_keeps_the_closes_its_rows_were_built_from(monkeypatch, data):
    before = [r for r in read(data / 'weekly.csv') if r['firm'] == 'BMNR']
    day = max(p['date'] for p in read(data / 'prices.csv') if p['ticker'] == 'BMNR' and p['date'] <= week(data, 'BMNR'))
    close = lambda t: next(p['close'] for p in read(data / 'prices.csv') if (p['date'], p['ticker']) == (day, t))
    eth = close('ETH')

    def revise(d):
        write(d / 'prices.csv', ['date', 'ticker', 'close', 'source'],
              [dict(p, close='1000') if p['date'] == day and p['ticker'] in ('ETH', 'BTC') else p
               for p in read(d / 'prices.csv') if (p['date'], p['ticker']) != (day, 'BMNR')])  # one revised, one gone
    assert run(monkeypatch, data, {'dat.prices': revise, 'dat.parse_bmnr': unreadable})[0] == 2
    assert close('ETH') == eth and close('BTC') == '1000'
    assert [r for r in read(data / 'weekly.csv') if r['firm'] == 'BMNR'] == before
