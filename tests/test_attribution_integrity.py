"""Mutation tests on copies of the real weekly tables. No changes to the archive."""
from pathlib import Path
import shutil

import pytest

from dat.balances import read, write
from dat.build_site import build


@pytest.fixture
def tables(tmp_path):
    for path in Path('data').glob('*.csv'):
        shutil.copyfile(path, tmp_path / path.name)
    return tmp_path


@pytest.mark.parametrize('damage', ['absent', 'duplicate', 'offset', 'source', 'orphan', 'nonfinite'])
def test_reject_damaged_attribution(tables, damage):
    path = tables / 'attribution.csv'
    rows = read(path)
    week = [r for r in rows if r['firm'] == 'BMNR' and r['week_end'] == '2026-06-07']
    assert week
    if damage == 'absent':
        rows = [r for r in rows if r not in week]
    elif damage == 'duplicate':
        rows.append(week[1])  # zero impact, so a totals check alone would miss it
    elif damage == 'offset':
        week[0]['dn_exact'], week[-1]['dn_exact'] = week[-1]['dn_exact'], week[0]['dn_exact']
    elif damage == 'source':
        next(r for r in week if r['filing_url'])['filing_url'] = ''
    elif damage == 'orphan':
        rows.append(dict(week[0], week_end='2026-06-08'))
    elif damage == 'nonfinite':
        week[-1]['dn_exact'] = 'nan'
    write(path, list(rows[0]), rows)
    with pytest.raises(ValueError, match=r'BMNR 2026-06-0[78].*attribution'):
        build(tables)


@pytest.mark.parametrize('table', ['weekly', 'balances'])
def test_reject_duplicate_dates(tables, table):
    path = tables / f'{table}.csv'
    rows = read(path)
    write(path, list(rows[0]), rows + [rows[0]])
    with pytest.raises(ValueError, match='weekly and balance dates'):
        build(tables)
