"""Done check (`python check.py [data_dir]`): exit 0 iff every assertion passes. stdlib only.

1-2. Live Strategy KPI API netSatsPerShare and amplification vs the rebuild (latest MSTR state from
     dat.engine.states, revalued at the API's latestPrice and the live MSTR price), within 0.5%. The text
     names any Strategy 8-K on EDGAR filed after the repo's latest stated week (the API moves with it). Not compared
     while dat.refresh holds Strategy back (data/behind.csv): the API has moved past the rows on purpose.
3.   BitMine rolled ETH vs strategicethreserve.xyz at its snapshot week (dat.parse_bmnr.check); SharpLink stated
     ETH vs the same site at its snapshot date, staleness measured against SharpLink's last filed date (dat.parse_sbet.check).
3c.  BitMine's weekly ETH vs the units its 10-Q and 10-K state at period end (dat.balances.BMNR_FILED_ETH), within 0.1%. The
     same company states both, but the 10-K's balance sheet is audited and the 10-Q is a separate filing. It says nothing
     about weeks after the latest of them.
4.   Residual test for every in-scope week (dat.engine.residual_test; MSTR from 2026-08-02). SharpLink residuals
     are reported per filed date, not tested (method.md).
5.   Reparse the cited SEC documents and compare the weekly ledger and staking estimates.
Network failures are failures. Writes <data_dir>/check.json {status, run_at, inputs_sha256, checks: [{name, compared, ok}]}.
"""
import contextlib, datetime as dt, io, json, os, signal, sys
from pathlib import Path
from decimal import Decimal
from dat.balances import load, read, read_behind, BMNR_FILED_ETH
from dat.weekly_release import input_hashes, skipped, verify_inputs, verify_release

TOL = 0.005


def result(name, compared, ok):
    return {'name': name, 'compared': compared, 'ok': bool(ok)}


def holdings_8k(f):
    """True if dat.parse_mstr parses the 8-K as a weekly holdings filing (others raise Skip)."""
    from dat.edgar import fetch
    from dat.parse_mstr import parse, Skip
    try:
        parse(fetch(f['url']), f)
    except Skip:
        return False
    return True


def newer_8k(week, filed, filings=None, holdings=holdings_8k):
    """Text naming the newest Strategy holdings 8-K on EDGAR filed after `filed`, so a stale repo explains a red
    #1/#2. Informational only: an EDGAR or parse error is reported in the text and does not change pass/fail."""
    try:
        if filings is None:
            from dat.edgar import filings as edgar_filings
            filings = edgar_filings(1050446)
        new = [f['filed'] for f in filings if f['filed'] > filed and holdings(f)]
    except Exception as e:
        return f'; EDGAR 8-K lookup failed: {type(e).__name__}: {e}'
    return f'; repo at week {week}; newer 8-K filed {max(new)} not yet parsed' if new else ''


def kpi(data_dir):
    """#1 netSatsPerShare and #2 amplification vs the live API."""
    bal, weekly, stated, actions = load(data_dir, 'MSTR')
    for r in read_behind(data_dir):
        if r['firm'] == 'MSTR' and r['last_week'] == bal[-1]['date'] == stated[-1]['week_end']:  # a stale marker skips nothing
            why = f"NOT COMPARED: Strategy is held at week {r['last_week']} since {r['since']} ({r['reason']})"
            return [result(f'{k} vs API', why, True) for k in ('netSatsPerShare', 'amplification')]
    from dat.engine import states, state_net
    from dat.snapshot_kpi import get_json, positive, KPI_URL
    from dat.prices import load as load_prices
    api = get_json(KPI_URL)['results']
    p = positive('latestPrice', api.get('latestPrice'))
    # The stock price only decides which converts and awards are in the money, so the latest saved one is enough.
    day, s = max((r['date'], float(r['close'])) for r in load_prices(os.path.join(data_dir, 'prices.csv')) if r['ticker'] == 'MSTR')
    w = bal[-1]['date']
    x = state_net({**states('MSTR', bal, weekly, stated, actions)[w], 'p': p, 's': s})
    src = f"state from 8-K for week {w} ({stated[-1]['filing_url']}; the API may reflect a newer 8-K), BTC ${p:,.2f} " \
          f"(API latestPrice), MSTR ${s:,.2f} on {day}" + newer_8k(w, stated[-1]['filed'])
    out = []
    for name, ours, key in (('netSatsPerShare', x['net_sats_per_share'], 'netSatsPerShare'),
                            ('amplification', x['amplification'], 'amplification')):
        theirs = positive(key, api.get(key))
        d = ours / theirs - 1
        out.append(result(f'{name} vs API', f'rebuilt {ours:,.4f} vs API {theirs:,.4f}: {d:+.3%} '
                                             f'(tolerance {TOL:.1%}); {src}', abs(d) <= TOL))
    return out


def eth_result(name, printed, code):
    """The parser check's last printed line. A retired source compared nothing."""
    line = printed.strip().splitlines()[-1]
    return result(name, 'NOT COMPARED: ' + line if code == 0 and ' RETIRED' in line else line, code == 0)


def bmnr_eth(data_dir):
    """#3 rolled ETH (first stated + cumulative buy_coin units, as parse_bmnr rolls it) vs strategicethreserve.xyz."""
    from dat.parse_bmnr import check
    _, _, stated, actions = load(data_dir, 'BMNR')
    acq = {}
    for a in actions:
        if a['action'] == 'buy_coin':
            acq[a['week_end']] = acq.get(a['week_end'], 0) + Decimal(a['units'])
    parsed = [{'week_end': r['week_end'], 'coins': Decimal(r['coins']), 'acquired': acq.get(r['week_end'])}
              for r in stated]
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = check(parsed, {})
    return [eth_result('BitMine ETH vs strategicethreserve.xyz', buf.getvalue(), code)]


def bmnr_filed_eth(data_dir, filed=BMNR_FILED_ETH):
    """#3c the weekly release's ETH vs the units the 10-Q or 10-K states at period end."""
    coins, out = {r['week_end']: int(r['coins']) for r in load(data_dir, 'BMNR')[2]}, []
    for date, units, week, form in filed:
        d = coins[week] / units - 1
        out.append(result(f'BitMine ETH vs {form} {date}', f'release for week {week} {coins[week]:,} vs {form} {units:,}: '
                                                            f'{d:+.4%} (tolerance 0.1%)', abs(d) <= 0.001))
    return out


def sbet_eth(data_dir):
    """#3b stated SharpLink ETH vs strategicethreserve.xyz at its snapshotDate (dat.parse_sbet.check)."""
    from dat.parse_sbet import check
    _, _, stated, actions = load(data_dir, 'SBET')
    parsed = [{'week_end': r['week_end'], 'coins': Decimal(r['coins'])} for r in stated]
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        code = check(parsed, actions)
    return [eth_result('SharpLink ETH vs strategicethreserve.xyz', buf.getvalue(), code)]


def sbet_residuals(data_dir):
    """#4b SharpLink residual per filed date, reported (never tested: no R check exists to test it against)."""
    from dat.engine import states, state_net, week_rows, attribute
    bal, weekly, stated, actions = load(data_dir, 'SBET')
    sts, weeks, out = states('SBET', bal, weekly, stated, actions), [b['date'] for b in bal], []
    for prev_w, w in zip(weeks, weeks[1:]):
        rows, obs = attribute(sts[prev_w], sts[w], week_rows('SBET', prev_w, w, sts[prev_w], sts[w], actions))
        usd = state_net(sts[w])['S'] * sts[w]['p']
        out.append(result(f'residual SBET {w} (report only)', f'NOT COMPARED: residual ${rows[-1]["dn_exact"] * usd / 1e6:+,.1f}M on '
                                                               f'observed ${obs * usd / 1e6:+,.1f}M since {prev_w}; not tested', True))
    return out


def residuals(data_dir):
    """#4 method.md item 5, per in-scope week."""
    from dat.engine import states, state_net, week_rows, attribute, residual_test, CHECK_FROM
    from dat.balances import reserve_checks
    out = []
    for firm, start in CHECK_FROM.items():
        bal, weekly, stated, actions = load(data_dir, firm)
        tol = {c[0]: float(c[4]) for c in reserve_checks(stated, actions, start) if c[4] is not None}
        sts, weeks = states(firm, bal, weekly, stated, actions), [b['date'] for b in bal]
        for prev_w, w in zip(weeks, weeks[1:]):
            if w < start or w not in tol:  # no R check that week (e.g. 2026-09-30 quarter-end row): report only
                continue
            prev, cur = sts[prev_w], sts[w]
            rows, obs = attribute(prev, cur, week_rows(firm, prev_w, w, prev, cur, actions))
            res, usd = rows[-1]['dn_exact'], state_net(cur)['S'] * cur['p']
            ok, which = residual_test(res, obs, tol[w] / usd)
            out.append(result(f'residual {firm} {w}', f'|residual| ${abs(res) * usd / 1e6:,.1f}M vs 5% of |observed| '
                                                        f'${abs(obs) * usd / 1e6:,.1f}M = ${0.05 * abs(obs) * usd / 1e6:,.1f}M '
                                                        f'or R rounding ±${tol[w] / 1e6:,.1f}M: {which}', ok))
    return out


def filing_urls(data_dir):
    """#5 Reparse fresh EDGAR responses. A successful HTTP status alone proves no amount."""
    from dat.edgar import client, filings
    from dat.weekly_sources import citations, verify, verify_dates
    root = Path(data_dir)
    actions, stated, prices, staking = (read(root / f'{name}.csv') for name in
                                        ('actions', 'stated', 'prices', 'staking'))
    verify_dates(citations(actions, stated), filings)
    hashes, estimates = verify(actions, stated, prices, client.get)
    matched = sorted(estimates.items()) == sorted((r['week_end'], r['eth_est']) for r in staking)
    row = result('SEC ledger replay', f'{len(hashes)} documents, {len(actions)} actions, {len(stated)} balances. SEC filing dates match. '
                 f'Staking estimates {"match" if matched else "differ"}.', matched)
    row['documents_sha256'] = hashes
    return [row]


def weekly_accounting(data_dir):
    from dat.weekly_audit import audit
    report = audit(data_dir)
    return [result('Weekly accounting', f'{len(report.weekly)} balances and {len(report.attribution)} effects '
                   'reconciled to the decimal calculation.', True)]


CHECKS = [weekly_accounting, kpi, bmnr_eth, bmnr_filed_eth, sbet_eth, residuals, sbet_residuals, filing_urls]


def run(data_dir='data', checks=CHECKS):
    """Run every check; an exception (network included) is a failed check, never a skip."""
    inputs = input_hashes(data_dir)
    out = []
    for fn in checks:
        try:
            rs = fn(data_dir)
        except Exception as e:
            rs = [result(fn.__name__, f'error: {type(e).__name__}: {e}', False)]
        for r in rs:
            word = 'SKIP' if skipped(r) else 'PASS' if r['ok'] else 'FAIL'
            print(f"{word} {r['name']}: {r['compared']}")
        out += rs
    if inputs != input_hashes(data_dir):
        out.append(result('input consistency', 'CSV inputs changed during the check', False))
    ok = any(not skipped(r) for r in out) and all(r['ok'] for r in out)
    return {'status': 'pass' if ok else 'fail',
            'inputs_sha256': inputs,
            'run_at': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'checks': out}


def main(data_dir='data', checks=CHECKS):
    d = {'status': 'fail', 'run_at': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
         'checks': [result('check.py', 'did not finish (crash or signal)', False)]}
    try:
        from dat.receipt import digest
        before = digest(data_dir)
        d = run(data_dir, checks)
        if digest(data_dir) != before:
            d['status'] = 'fail'
        if checks is CHECKS:
            d['calculation_sha256'] = before
    finally:  # an unexpected exception or SIGTERM still leaves a fail record
        with open(os.path.join(data_dir, 'check.json'), 'w') as f:
            json.dump(d, f, indent=1)
            f.write('\n')
    skips = sum(map(skipped, d['checks']))
    print(f"{d['status'].upper()}: {sum(r['ok'] for r in d['checks']) - skips}/{len(d['checks']) - skips} checks pass"
          + (f', {skips} not compared' if skips else ''))
    return 0 if d['status'] == 'pass' else 1


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))  # run finally blocks on a step timeout
    sys.exit(main(*sys.argv[1:]))
