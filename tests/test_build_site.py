import json
import pytest
from dat.balances import read
from dat.build_site import build, week_items, bmnr_r_note, excluded_sentence, BMNR_R_NOTE
from dat.parse_bmnr import excluded_holdings


@pytest.fixture(scope='module')
def site():
    return json.loads(json.dumps(build()))  # offline: cached releases only


def test_headline_break_even_is_100_m(site):
    assert {h['firm'] for h in site['headline']} == {'MSTR', 'BMNR', 'SBET'}
    for h in site['headline']:
        latest = max((w for w in site['weeks'] if w['firm'] == h['firm']), key=lambda w: w['week_end'])
        if h['firm'] == 'SBET':  # no preferred: no break-even price, m vs 1 only
            assert h['m'] == latest['m'] and h['break_even'] is None and 'no rotation' in h['sentence']
            assert f"{h['m']:.3f}" in h['sentence'] and '—' not in h['sentence'] + h['close_sentence']
            continue
        assert h['m'] == latest['m'] and h['break_even'] == round(100 * latest['m'], 2)
        assert f"${h['break_even']:.2f}." in h['sentence']


def test_title_is_memo_title(site):
    with open('docs/memo.md') as f:
        assert site['title'] == f.readline().rstrip('\n').removeprefix('# ')


def test_sharplink_residual_note_names_every_date_with_a_residual(site):
    [note] = [n['text'] for n in site['notes'] if n['text'].startswith("SharpLink's residuals")]
    dates = [w['week_end'] for w in site['weeks'] if w['firm'] == 'SBET' and w['value'] and abs(w['value']['residual']) >= 1]
    assert dates and all(f'On {d}:' in note for d in dates)


def test_every_map_point_links_to_a_filing(site):
    # app.js mapPoints: q and m present, or SharpLink (no preferred, drawn at q = 1)
    points = [w for w in site['weeks'] if w['m'] is not None and (w['q'] is not None or w['firm'] == 'SBET')]
    filed = sum(r['firm'] == 'SBET' for r in read('data/stated.csv'))
    assert len(points) >= 30 and sum(w['firm'] == 'SBET' for w in points) == filed
    for w in points:
        assert w['filing_urls'] and all(u.startswith('https://www.sec.gov/') for u in w['filing_urls'])


def test_bars_sum_to_observed(site):
    weeks = [w for w in site['weeks'] if w['value'] is not None]
    assert len(weeks) == len(site['weeks']) - 3  # one anchor week per firm
    for w in weeks:
        assert set(w['value']) == set(site['categories'])
        total = sum(w['value'].values()) + w['price'] + w['itm_flip']
        assert total == pytest.approx(w['observed'], abs=1), (w['firm'], w['week_end'])


def test_week_items_carry_the_filed_rows_and_sum_to_the_bars(site):
    weeks = [w for w in site['weeks'] if w['value'] is not None]
    assert all(w['items'] == [] for w in site['weeks'] if w['value'] is None)
    for w in weeks:
        k = w['n'] * w['S'] * w['p'] / 1e4  # dollars per basis point of that week's n
        filed = sum(v for c, v in w['value'].items() if c != 'residual') - w['est_issuance']
        assert sum(i['bp'] for i in w['items']) * k == pytest.approx(filed, abs=0.0002 * k * (len(w['items']) + 1) + 1), (w['firm'], w['week_end'])
        assert all(i['url'].startswith('https://www.sec.gov/') for i in w['items'])


def test_week_items_raise_when_a_filed_row_is_missing():
    act = {'action': 'issue_common', 'ticker': 'MSTR', 'usd': '10', 'units': '1', 'avg_price': '10', 'filing_url': 'u', 'note': ''}
    att = {'firm': 'MSTR', 'week_end': 'w', 'action': 'issue_common', 'ticker': 'MSTR', 'usd': '10', 'm': '1.1', 'q': '', 'dn_exact': '1e-9', 'filing_url': 'u'}
    assert week_items([act], [att], 1e-3)[0]['bp'] == 0.01
    with pytest.raises(ValueError):
        week_items([], [att], 1e-3)
    with pytest.raises(ValueError):
        week_items([act, act], [att], 1e-3)
    with pytest.raises(ValueError):
        week_items([{**act, 'usd': '12'}], [att], 1e-3)


def test_totals_sum_to_observed(site):
    assert set(site['totals']) == {'MSTR', 'BMNR', 'SBET'}
    for firm, x in site['totals'].items():
        assert x['since'] == min(w['week_end'] for w in site['weeks'] if w['firm'] == firm)
        total = x['actions'] + x['carry'] + x['est_issuance'] + x['residual'] + x['price'] + x['itm_flip']
        assert total == pytest.approx(x['observed'], abs=1), firm


def test_deterministic_apart_from_generated_at():
    a, b = build(), build()
    a.pop('generated_at'), b.pop('generated_at')
    assert json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


# Holdings sentence of BitMine's 2026-09-21 release (0001493152-26-043486, ex99-1), verbatim.
RELEASE_0921 = ('<p>As of September 20, 2026 at 9:00pm ET, the Company\u2019s crypto holdings are comprised of 5,983,940 ETH '
                'at $2,688 per ETH (per Coinbase), 212 Bitcoin (BTC), $180 million stake in Beast Industries, $105 million '
                'stake in Eightco Holdings (NASDAQ: ORBS) (\u201cmoonshots\u201d) and total cash &amp; marketable securities '
                'of $714 million. Bitmine\u2019s ETH holdings are 4.9% of the ETH supply (of 122.1 million ETH).</p>')


def test_excluded_holdings_0921():
    x = excluded_holdings(RELEASE_0921)
    assert x == {'week_end': '2026-09-20', 'btc': 212,
                 'stakes': [('Beast Industries', 180_000_000), ('Eightco Holdings', 105_000_000)]}
    assert excluded_sentence(x) == ("BitMine's 2026-09-20 release lists 212 BTC, a $180 million stake in Beast Industries "
                                    "and a $105 million stake in Eightco Holdings; these are excluded.")


def test_excluded_holdings_missing_is_omitted():
    assert excluded_holdings('<p>No holdings sentence here.</p>') is None
    url = 'https://www.sec.gov/Archives/edgar/data/1829311/000000000000000000/ex99-1.htm'
    note = bmnr_r_note(url, online=False)  # not cached, offline: warn and omit
    assert note == {'group': 'coverage', 'text': BMNR_R_NOTE, 'url': None}


def week(site, firm, w):
    return next(x for x in site['weeks'] if x['firm'] == firm and x['week_end'] == w)


def test_dollars_moved_excludes_carry(site):
    # MSTR 9/20: retire STRC $174.0M + buy BTC $75.7M; the $57.4M dividend/interest carry row is not an action.
    assert week(site, 'MSTR', '2026-09-20')['dollars_moved'] == 249_700_000


def test_est_issuance_in_issue_common_and_flagged(site):
    w = week(site, 'BMNR', '2026-09-20')
    assert w['est_issuance'] == pytest.approx(6_069_646, abs=1)
    assert w['value']['issue_common'] == w['est_issuance']  # BitMine files no issuance: all of it is the estimate


@pytest.mark.parametrize('body', ['', 'not json', '[1, 2]'])
def test_bad_check_json_is_not_yet_run(tmp_path, body, capsys):
    from dat.build_site import load_check
    (tmp_path / 'check.json').write_text(body)
    assert load_check(str(tmp_path / 'check.json')) == {'status': 'not yet run'}
    assert 'warning' in capsys.readouterr().err
    assert load_check(str(tmp_path / 'missing.json')) == {'status': 'not yet run'}


def test_title_states_break_even_figures(site):
    h = {x['firm']: x for x in site['headline']}
    for f in ('MSTR', 'BMNR'):
        assert f"${h[f]['break_even']:.2f}" in site['title'] and f"{h[f]['m']:.3f}" in site['title']
    assert ' of ' not in site['title'] and '—' not in site['title']  # no counts, no em dash


def test_worked_example_traces_to_its_row(site):
    x = site['example']
    assert x['filing_url'].startswith('https://www.sec.gov/') and x['adds_usd'] == round(x['notional'] - x['usd'])
    assert x['usd'] == 25_000_000 and x['adds_usd'] == 3_893_000  # method.md rounding note: as filed, $3.893M


def test_every_note_has_a_group(site):
    assert {n['group'] for n in site['notes']} == {'estimate', 'coverage', 'convention'}


# BitMine gross ETH per 1,000 basic shares (the ETH per share panel): weekly on the estimated count, filed counts as the check.
def test_eth_per_share_weekly_line(site):
    e = site['eth_per_share']
    stated = [w['week_end'] for w in site['weeks'] if w['firm'] == 'BMNR']
    assert [r['week_end'] for r in e['weeks']] == stated  # one point per stated BitMine week
    for r in e['weeks']:
        assert r['per_1000'] == round(1000 * r['eth'] / r['basic'], 4)
        assert r['filing_url'].startswith('https://www.sec.gov/Archives/edgar/data/1829311/')
    first = e['weeks'][0]
    assert (first['week_end'], first['basic'], first['estimated']) == ('2026-05-31', 579_652_432, False)
    by = {r['week_end']: r for r in e['weeks']}  # the week holding the 11/04 10-K cover count is anchored, not estimated
    assert (by['2026-11-08']['basic'], by['2026-11-08']['estimated']) == (626_451_021, False)
    assert all(r['estimated'] for r in e['weeks'] if r['week_end'] > '2026-11-08')  # later weeks: estimated from the cover


def test_eth_per_share_filed_checks(site):
    e = site['eth_per_share']
    a0, a1, a2, a3 = e['filed']
    assert (a0['date'], a0['shares'], a0['per_1000']) == ('2026-05-31', 579_652_432, [9.3451])
    assert (a1['date'], a1['shares'], a1['eth_weeks']) == ('2026-07-09', 603_226_394, ['2026-07-05', '2026-07-12'])
    assert a1['per_1000'] == [9.5192, 9.5653]  # ETH held on 7/05 and 7/12 over the 7/09 cover count
    by = {r['week_end']: r for r in e['weeks']}
    assert by['2026-07-12']['basic'] == 603_226_394 and not by['2026-07-12']['estimated']  # anchored, so error 0 there
    assert (a2['date'], a2['shares'], a2['eth_weeks'], a2['per_1000']) == ('2026-08-31', 613_267_022, ['2026-08-30', '2026-09-07'],
                                                                         [9.6224, 9.6682])
    assert (a3['date'], a3['shares'], a3['eth_weeks'], a3['per_1000']) == ('2026-11-04', 626_451_021, ['2026-11-01', '2026-11-08'],
                                                                         [9.6743, 9.6897])
    for f in (a0, a1):
        assert f['share_url'].endswith('bmnr-20260531.htm')
    for f in (a2, a3):
        assert f['share_url'].endswith('bmnr-20260831.htm')
    for f in e['filed']:
        assert all(u.startswith('https://www.sec.gov/') for u in f['eth_urls'])


def test_eth_per_share_waits_for_a_cover_week_with_no_release(monkeypatch):
    from dat import build_site
    before = build_site.eth_per_share('data')
    monkeypatch.setattr(build_site, 'BMNR_LATER', build_site.BMNR_LATER + [('2098-12-30', 1, '2099-01-04', '10-Q cover')])
    assert build_site.eth_per_share('data') == before


def test_every_later_count_names_its_filing():
    from dat.balances import BMNR_COUNT_URL, BMNR_LATER
    assert set(BMNR_COUNT_URL) == {d for d, _, _, _ in BMNR_LATER}


def test_eth_per_share_error_and_note(site):
    c, note = site['eth_per_share']['check'], site['eth_per_share']['note']
    # The 7/09 count rebuilt from 5/31 with the unscaled estimate (dat.balances.bmnr_segments without its scale).
    assert (c['estimate'], c['filed'], c['error'], c['error_pct']) == (601_267_322, 603_226_394, -1_959_072, -0.325)
    assert f"{c['estimate']:,}" in note and '1,959,072 (0.33%) under' in note
    # From each filed count, the unscaled estimate to the next filed count (10-K balance sheet 8/31, 10-K cover 11/04).
    l1, l2 = c['later']
    assert (l1['estimate'], l1['filed'], l1['error'], l1['error_pct']) == (613_431_857, 613_267_022, 164_835, 0.027)
    assert (l2['estimate'], l2['filed'], l2['error'], l2['error_pct']) == (627_393_451, 626_451_021, 942_430, 0.15)
    assert '942,430 (0.15%) over' in note and 'No share count has been filed since' not in note
    assert f"{site['eth_per_share']['bias_pct']:.2f}% of S by {site['eth_per_share']['bias_week']}" in note
    assert '—' not in note and 'estimated basic share count' in note


def test_trade_rates_reconcile_to_exact_attribution(site):
    for w in site['weeks']:
        if not w['items']:
            continue
        for item in w['items']:
            if item['action'] == 'carry':
                assert item['per100'] is None
            else:
                value = item['per100'] * item['usd'] / 100
                assert value / (w['n'] * w['S'] * w['p']) * 10000 == pytest.approx(item['bp'], abs=0.0001)


def test_daily_uses_only_complete_sessions_after_last_balance(site):
    from dat.build_site import FIRMS
    from dat.daily import closes
    book = closes('data/prices.csv')
    assert 'SBET' not in site['daily']
    for firm, rows in site['daily'].items():
        w = max(r['week_end'] for r in site['weeks'] if r['firm'] == firm)
        f = FIRMS[firm]
        assert [r['date'] for r in rows] == sorted(day for day, q in book.items()
            if day > w and {firm, f['pref'], f['coin']} <= q.keys())
        for r in rows:
            q = book[r['date']]
            assert (r['s'], r['close'], r['p']) == (q[firm], q[f['pref']], q[f['coin']])


def test_daily_reprices_filed_balance_and_skips_partial_quotes():
    from dat import daily, engine
    from dat.build_site import FIRMS
    firm = 'MSTR'
    def pick(name):
        return [r for r in read('data/' + name + '.csv') if r['firm'] == firm]
    weekly = {r['week_end']: r for r in pick('weekly')}
    day = '2026-12-20'
    st = engine.states(firm, pick('balances'), weekly, pick('stated'), pick('actions'))[day]
    quotes = {'MSTR': 60.0, 'STRC': 97.0, 'BTC': 46000.0}  # synthetic
    row, = daily.reprice({'2026-12-21': quotes}, firm, FIRMS[firm], day, st)
    assert (row['date'], row['s'], row['close']) == ('2026-12-21', 60.0, 97.0) and row['m'] > 1
    for ticker in ('BTC', 'STRC', 'MSTR'):
        partial = {k: v for k, v in quotes.items() if k != ticker}
        assert daily.reprice({'2026-12-21': partial}, firm, FIRMS[firm], day, st) == []


def test_daily_network_failure_keeps_committed_prices(monkeypatch, capsys):
    from dat import daily
    def unavailable(*args, **kwargs):
        raise TimeoutError()
    monkeypatch.setattr(daily.prices, 'coins', unavailable)
    assert daily.closes('data/prices.csv', True) == daily.closes('data/prices.csv')
    assert 'warning' in capsys.readouterr().err


def test_held_firm_does_not_get_a_daily_comparison(monkeypatch):
    from dat import build_site
    monkeypatch.setattr(build_site, 'behind', lambda data_dir: [{'firm': 'BMNR'}])
    assert set(build_site.build()['daily']) == {'MSTR'}
