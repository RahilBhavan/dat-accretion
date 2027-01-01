"""Bind the done check to its exact calculation inputs before Pages staging."""
from datetime import datetime, timezone, timedelta
import hashlib
import json
from pathlib import Path


def digest(data_dir):
    root = Path(__file__).resolve().parents[1]
    h = hashlib.sha256()
    data = Path(data_dir)
    for path in [root/'check.py', *sorted((root/'dat').glob('*.py')), *sorted(data.rglob('*.csv'))]:
        name = path.relative_to(data).as_posix() if path.is_relative_to(data) else path.name
        h.update(name.encode()+b'\0'+hashlib.sha256(path.read_bytes()).digest())
    return h.hexdigest()


def verify(check, data_dir, now=None):
    if check.get('status') != 'pass' or not check.get('checks') or not all(r.get('ok') for r in check['checks']):
        raise ValueError('No passing done check')
    expected = check.get('inputs_sha256')
    if isinstance(expected, dict):
        from dat.weekly_release import verify_release
        verify_release(check, data_dir)
        expected = check.get('calculation_sha256')
    if expected != digest(data_dir):
        raise ValueError('Done check does not cover this code and data')
    stamp = datetime.fromisoformat(check.get('run_at') or '')
    if stamp.tzinfo is None:
        raise ValueError('Missing check time zone')
    age = (now or datetime.now(timezone.utc)) - stamp
    if not timedelta(0) <= age <= timedelta(hours=36):
        raise ValueError('Done check outside 36-hour release window')


if __name__ == '__main__':
    verify(json.loads(Path('data/check.json').read_text()), 'data')
