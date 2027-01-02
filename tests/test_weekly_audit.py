"""Fault injection on copies of real filings and model outputs."""
from datetime import datetime, timedelta, UTC
from pathlib import Path
import shutil

import pytest

import check
from dat import balances, build_site, engine, playbook, weekly_archive, weekly_audit, weekly_sources

# The filing cache is not in Git. check.py replays the same filings live before any release.
def cached_filings():
    docs = weekly_sources.citations(balances.read('data/actions.csv'), balances.read('data/stated.csv'))
    urls = {d['url'] for d in docs} | {u for u, _, _ in weekly_sources.QUARTERS}
    return all(Path('data/raw', *u.split('/')[-2:]).is_file() for u in urls)


needs_filings = pytest.mark.skipif(not cached_filings(), reason='needs every cited filing in the local cache')


@pytest.fixture
def tables(tmp_path):
    for path in Path('data').glob('*.csv'):
        shutil.copyfile(path, tmp_path / path.name)
    return tmp_path


def edit(root, name, change):
    path = root / (name + '.csv')
    rows = balances.read(path)
    fields = list(rows[0])
    change(rows)
    balances.write(path, fields, rows)


@pytest.mark.parametrize('table,field,value,match', [
    ('weekly', 'm', '0.000010', 'rebuilt'),
    ('weekly', 'n', '0.000010', 'rebuilt'),
    ('weekly', 'price_date', '2026-05-28', 'rebuilt'),
    ('balances', 'shares_diluted', '1', 'rebuilt'),
    ('balances', 'debt', '10', 'rebuilt'),
    ('balances', 'source', '', 'rebuilt'),
    ('prices', 'close', 'NaN', 'Nonfinite'),
    ('prices', 'close', '0', 'invalid close'),
    ('stated', 'filing_url', 'https://example.invalid/incorrect', 'invalid filing_url'),
    ('stated', 'filed', '2099-01-01', 'conflicting|future'),
    ('actions', 'units', 'NaN', 'Nonfinite'),
])
def test_reject_inconsistent_inputs(tables, table, field, value, match):
    edit(tables, table, lambda rows: rows[0].update({field: value}))
    with pytest.raises(ValueError, match=match):
        build_site.build(tables)


@pytest.mark.parametrize('table', ['stated', 'actions', 'prices'])
def test_conflicts(tables, table):
    edit(tables, table, lambda rows: rows.append(rows[0]))
    with pytest.raises(ValueError, match='Duplicate'):
        playbook.build(tables)


def test_stale_even_if_rebuilt(tables, monkeypatch):
    # A rebuild from older prices is internally consistent. The audit must still see that the limit was widened.
    edit(tables, 'prices', lambda rows: rows.__setitem__(slice(None), [
        r for r in rows if not '2026-09-17' <= r['date'] <= '2026-09-20' or r['ticker'] in ('BTC', 'ETH')]))
    monkeypatch.setattr(weekly_audit, 'MAX_CLOSE_AGE', 4)
    balances.main(tables)
    with pytest.raises(ValueError, match='stale close'):
        weekly_audit.audit(tables)


def test_decimal_check_catches_engine_and_output_wrong_together(tables, monkeypatch):
    real = engine.apply

    def omit_cost(st, a):
        if a['ticker'] == 'DIV':
            return st
        return real(st, a)

    monkeypatch.setattr(engine, 'apply', omit_cost)
    # Replay using that same bad engine still matches. Residual absorbs the error.
    assert engine.main(tables) == 0
    with pytest.raises(ValueError, match='second calculation of attribution differs'):
        weekly_audit.audit(tables)


def test_award_reset_and_estimates():
    report = build_site.build()
    by = {(w['firm'], w['week_end']): w for w in report['weeks']}
    row = by['BMNR', '2026-09-07']
    assert row['evidence']['shares'] == 'estimated' and row['est_issuance'] != 0
    assert row['items'][0]['basis'] == 'estimated'
    assert by['SBET', '2026-06-16']['evidence']['cash'] == 'derived'
    assert by['BMNR', '2026-06-14']['evidence']['preferred_basis'] == 'issue price'
    assert by['MSTR', '2026-05-31']['evidence']['unreported_cash']
    assert all(w['evidence']['holdings']['url'] in w['filing_urls'] for w in by.values())
    assert report['coverage']['SBET']['status'] in ('irregular disclosures', 'held')


def test_submission_dates():
    docs = weekly_sources.citations([], balances.read('data/stated.csv'))
    with pytest.raises(ValueError, match='SEC submission missing'):
        weekly_sources.verify_dates(docs, lambda cik: [])


def test_missing_expired_future_and_mismatched_checks(tables):
    record = check.run(tables, [check.weekly_accounting])
    with pytest.raises(ValueError, match='SEC replay'):
        check.verify_release(record, tables)
    for delta in (timedelta(hours=-49), timedelta(days=1)):
        with pytest.raises(ValueError, match='48 hours'):
            check.verify_inputs(dict(record, run_at=(datetime.now(UTC) + delta).isoformat()), tables)
    with pytest.raises(ValueError):
        check.verify_inputs(dict(record, run_at='2026-12-29'), tables)


@needs_filings
def test_replay_rejects_incorrect_amount(tables):
    edit(tables, 'actions', lambda rows: rows[0].update(usd='1'))
    with pytest.raises(ValueError, match='actions.csv differs'):
        weekly_sources.verify(*(balances.read(tables / (n + '.csv')) for n in ('actions', 'stated', 'prices')),
                              weekly_sources.cached('data/raw'))


@needs_filings
def test_capture_cutoffs_and_corruption(tmp_path):
    before = datetime.now(UTC)
    first = weekly_archive.capture(archive=tmp_path)
    with pytest.raises(LookupError):
        weekly_archive.as_of(before, tmp_path)
    with pytest.raises(ValueError, match='time zone'):
        weekly_archive.as_of(before.replace(tzinfo=None), tmp_path)
    report = weekly_archive.as_of(datetime.now(UTC), tmp_path)
    at = datetime.fromisoformat(report['captured_at'])
    assert report['actions'] == balances.read('data/actions.csv')
    assert len(report['weeks']) == len(balances.read('data/weekly.csv'))
    assert report['documents_sha256']
    second = weekly_archive.capture(archive=tmp_path)
    assert first != second and weekly_archive.as_of(at, tmp_path) == report
    second.write_bytes(second.read_bytes()[:-1])
    with pytest.raises(ValueError, match='checksum'):
        weekly_archive.as_of(datetime.now(UTC), tmp_path)
    assert weekly_archive.as_of(at, tmp_path) == report


def test_replay_compares_order_within_a_week():
    fields = ('firm', 'week_end', 'action', 'filing_url')
    a, b = (dict(firm='SBET', week_end='2026-06-28', action=k, filing_url='synthetic') for k in ('buy_coin', 'issue_common'))
    weekly_sources.compare('actions.csv', [b, a], [a, b], fields)
    first, second = dict(a, filing_url='synthetic-8k'), dict(a, filing_url='synthetic-exhibit')
    weekly_sources.compare('actions.csv', [first, second], [second, first], fields)  # one filing, two documents
    with pytest.raises(ValueError, match='not in ledger order'):
        weekly_sources.compare('actions.csv', [a, b], [b, a], fields)
    with pytest.raises(ValueError, match='differs from'):
        weekly_sources.compare('actions.csv', [a, b], [a, b, b], fields)


def test_filing_links_may_end_in_html():
    row = dict(firm='BMNR', week_end='2027-01-03', filed='2027-01-04',
               filing_url='https://www.sec.gov/Archives/edgar/data/1829311/000000000027000001/ex99-1.html')
    assert weekly_sources.citations([], [row])[0]['accession'] == '0000000000-27-000001'


def test_equal_dividends_in_one_week_are_not_duplicates(tables):
    """Synthetic: a second carry row equal to the first must fail on its effect, not as a duplicate."""
    def twice(rows):
        carry = next(r for r in rows if r['firm'] == 'BMNR' and r['action'] == 'carry')
        rows.append(dict(carry))
    edit(tables, 'actions', twice)
    with pytest.raises(ValueError) as error:
        weekly_audit.audit(tables)
    assert 'Duplicate' not in str(error.value)
    edit(tables, 'actions', lambda rows: rows.append(dict(next(r for r in rows if r['action'] == 'issue_common'))))
    with pytest.raises(ValueError, match='Duplicate'):
        weekly_audit.audit(tables)


def test_published_tables_carry_every_price_date_and_source():
    from pathlib import Path
    assert Path('data/weekly.csv').read_text().splitlines()[0].split(',') == balances.WEEK_FIELDS
    assert Path('data/prices.csv').read_text().splitlines()[0] == 'date,ticker,close,source'
