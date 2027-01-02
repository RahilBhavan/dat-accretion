"""Bind public check results to the checked input tables, disclosures and time."""
import datetime as dt
import hashlib
from pathlib import Path

from dat.balances import read

# Every table the public site serves. The check record covers all of them.
PUBLIC_TABLES = (
    'actions', 'attribution', 'balances', 'behind', 'btc_month_end', 'bmnr_supply_share', 'prices',
    'staking', 'stated', 'sec_closes', 'iex_closes', 'weekly', 'capital/daily', 'capital/deals',
    'capital/f13_holders', 'capital/f13_totals', 'capital/ownership', 'capital/reasons',
    'capital/resale', 'capital/terms',
)


def skipped(r):
    """Nothing was tested (Strategy is held, the outside source is retired, or the figure is report only): does not
    fail the check, and is not counted as a pass."""
    return r['compared'].startswith('NOT COMPARED')


def input_hashes(data_dir):
    """Identify the public CSV inputs. Exclude the check itself and local EDGAR caches."""
    root = Path(data_dir)
    return {name + '.csv': hashlib.sha256(path.read_bytes()).hexdigest()
            for name in PUBLIC_TABLES if (path := root / (name + '.csv')).is_file()}


def verify_inputs(record, data_dir='data'):
    """Refuse to attach another dataset's status to the public weekly build."""
    inputs = input_hashes(data_dir)
    if not isinstance(record, dict) or not isinstance(record.get('run_at'), str):
        raise ValueError('Missing data check timestamp')
    timestamp = dt.datetime.fromisoformat(record['run_at'])
    if timestamp.tzinfo is None or not dt.timedelta(0) <= dt.datetime.now(dt.timezone.utc) - timestamp <= dt.timedelta(hours=48):
        raise ValueError('Data check is future-dated or older than 48 hours')
    if (record.get('status') != 'pass' or not isinstance(record.get('checks'), list)
            or not all(isinstance(r, dict) and r.get('ok') is True and isinstance(r.get('name'), str)
                       and isinstance(r.get('compared'), str) for r in record['checks'])
            or not any(not skipped(r) for r in record['checks'])):
        raise ValueError('Missing or unsuccessful data checks')
    if 'weekly.csv' not in inputs or inputs != record.get('inputs_sha256'):
        raise ValueError('Weekly inputs differ from check.json. Run the data checks again.')


def verify_release(record, data_dir='data'):
    from dat.weekly_sources import citations, QUARTERS
    verify_inputs(record, data_dir)
    root = Path(data_dir)
    required = {'Weekly accounting', 'SEC ledger replay'}
    passed = {r['name']: r for r in record['checks'] if not skipped(r)}
    if not required <= passed.keys():
        raise ValueError('Missing weekly accounting or SEC replay. Run check.py again.')
    docs = citations(read(root / 'actions.csv'), read(root / 'stated.csv'))
    expected = {d['url'] for d in docs} | {u for u, _, _ in QUARTERS}
    hashes = passed['SEC ledger replay'].get('documents_sha256', {})
    if (not isinstance(hashes, dict) or set(hashes) != expected
            or any(not isinstance(v, str) or len(v) != 64 or any(c not in '0123456789abcdef' for c in v)
                   for v in hashes.values())):
        raise ValueError('SEC evidence does not cover the ledger')
