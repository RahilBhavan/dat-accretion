import datetime as dt, json
import check


def ok(data_dir):
    return [check.result('a', '1 vs 1', True), check.result('b', '2 vs 2', True)]


def bad(data_dir):
    return [check.result('c', '1 vs 9', False)]


def offline(data_dir):
    raise OSError('network down')


def test_all_pass_exit_0_and_shape(tmp_path):
    assert check.main(str(tmp_path), [ok]) == 0
    d = json.loads((tmp_path / 'check.json').read_text())
    assert set(d) == {'status', 'run_at', 'checks', 'inputs_sha256'} and d['status'] == 'pass'
    assert dt.datetime.strptime(d['run_at'], '%Y-%m-%dT%H:%M:%SZ')
    assert d['checks'] == [{'name': 'a', 'compared': '1 vs 1', 'ok': True}, {'name': 'b', 'compared': '2 vs 2', 'ok': True}]


def test_one_failure_fails(tmp_path):
    assert check.main(str(tmp_path), [ok, bad]) == 1
    assert json.loads((tmp_path / 'check.json').read_text())['status'] == 'fail'


def test_network_error_is_a_failure_not_a_skip(tmp_path):
    d = check.run(str(tmp_path), [ok, offline])
    assert d['status'] == 'fail'
    assert d['checks'][-1] == {'name': 'offline', 'compared': 'error: OSError: network down', 'ok': False}


def test_no_checks_is_not_a_pass(tmp_path):
    assert check.run(str(tmp_path), [])['status'] == 'fail'


def test_residuals_offline_all_pass():
    rs = check.residuals('data')
    assert len(rs) >= 8 and all(r['ok'] for r in rs)


def test_crash_still_writes_fail_record(tmp_path):
    def boom(data_dir):
        raise KeyboardInterrupt  # escapes run()'s per-check except, like an unexpected crash
    try:
        check.main(str(tmp_path), [boom])
    except KeyboardInterrupt:
        pass
    d = json.loads((tmp_path / 'check.json').read_text())
    assert d['status'] == 'fail' and d['checks'][0]['name'] == 'check.py'


def test_a_retired_source_and_report_only_residuals_are_not_counted_as_passes(tmp_path, capsys):
    retired = check.eth_result('eth', 'anchor\nstrategicethreserve.xyz RETIRED, no independent ETH check: closed\n', 0)
    assert check.skipped(retired) and retired['ok']
    assert not check.skipped(check.eth_result('eth', 'rolled 5 vs site 5 OK\n', 0))
    failed = check.eth_result('eth', 'rolled 5 vs site 9 FAIL\n', 1)
    assert not failed['ok'] and not check.skipped(failed)
    residuals = check.sbet_residuals('data')
    assert residuals and all(map(check.skipped, residuals))
    assert check.main(str(tmp_path), [ok, lambda d: [retired]]) == 0
    assert capsys.readouterr().out.strip().endswith('PASS: 2/2 checks pass, 1 not compared')
    assert check.main(str(tmp_path), [ok, lambda d: [retired, failed]]) == 1
    assert capsys.readouterr().out.strip().endswith('FAIL: 2/3 checks pass, 1 not compared')


def test_bitmine_weekly_eth_matches_the_filed_period_end_counts():
    assert all(r['ok'] for r in check.bmnr_filed_eth('data'))
    off, = check.bmnr_filed_eth('data', [('2026-08-31', 5_890_000, '2026-08-30', '10-K')])  # 0.19% apart
    assert not off['ok'] and not check.skipped(off)


def test_release_record_is_bound_to_inputs(tmp_path):
    import pytest

    table = tmp_path / 'weekly.csv'
    table.write_text('synthetic')
    record = check.run(tmp_path, [ok])
    check.verify_inputs(record, tmp_path)
    with pytest.raises(ValueError, match='Missing weekly accounting'):
        check.verify_release(record, tmp_path)
    with pytest.raises(ValueError):
        check.verify_release(dict(record, inputs_sha256=None), tmp_path)
    table.write_text('revised')
    with pytest.raises(ValueError):
        check.verify_release(record, tmp_path)

    def change(_):
        table.write_text('changed while checking')
        return ok(tmp_path)

    assert check.run(tmp_path, [change])['status'] == 'fail'
    assert check.run(tmp_path, [lambda _: [check.result('example', 'NOT COMPARED', True)]])['status'] == 'fail'
