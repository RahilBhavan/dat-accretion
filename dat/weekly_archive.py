"""Capture a checked weekly reconstruction or read the last local capture at a UTC cutoff."""
import argparse
from datetime import datetime, UTC
from hashlib import sha256
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile

from dat import balances, weekly_audit, weekly_sources

ARCHIVE = Path.home() / '.local/share/dat-accretion/weekly'
TABLES = ('actions', 'stated', 'balances', 'weekly', 'prices', 'staking', 'attribution', 'behind')
MODULES = ('weekly_archive', 'weekly_audit', 'weekly_sources', 'balances', 'strategy_register',
           'engine', 'prices', 'parse_mstr', 'parse_bmnr', 'parse_sbet')


def stamp(when):
    if when.tzinfo is None:
        raise ValueError('Cutoff requires a time zone')
    return when.astimezone(UTC).strftime('%Y%m%dT%H%M%S.%fZ')


def inputs(root):
    files = {f'data/{t}.csv': (root / f'{t}.csv').read_bytes() for t in TABLES}
    for name in MODULES:
        files[f'dat/{name}.py'] = Path(__file__).with_name(name + '.py').read_bytes()
    return files


def capture(data_dir='data', archive=ARCHIVE):
    """Record local knowledge at completion. Never accept a user-specified capture date."""
    root, folder = Path(data_dir), Path(archive)
    original = inputs(root)
    files = original.copy()
    audit = weekly_audit.audit(root)
    cached = weekly_sources.cached(root / 'raw')

    def source(url):
        body = cached(url)
        files['raw/' + '/'.join(url.split('/')[-2:])] = body
        return body

    hashes, estimates = weekly_sources.verify(audit.actions, audit.stated, balances.read(root / 'prices.csv'), source)
    if sorted(estimates.items()) != sorted((r['week_end'], r['eth_est']) for r in balances.read(root / 'staking.csv')):
        raise ValueError('Staking estimates differ from cached disclosures')
    if inputs(root) != original:
        raise ValueError('Weekly inputs changed during capture')
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=folder) as tmp:
        with ZipFile(tmp, 'w', compression=ZIP_DEFLATED) as bundle:
            for name, body in files.items():
                bundle.writestr(name, body)
            captured = datetime.now(UTC)
            report = {
                'version': 1, 'captured_at': captured.isoformat(),
                'basis': 'Retrospective model as captured locally. Earlier periods can include later disclosures.',
                'coverage': audit.coverage, 'documents_sha256': hashes,
                'files_sha256': {k: sha256(v).hexdigest() for k, v in files.items()},
                'weeks': [dict(r, evidence=audit.evidence[r['firm'], r['week_end']]) for r in audit.weekly],
                'actions': audit.actions, 'attribution': audit.attribution, 'balances': audit.balances,
            }
            bundle.writestr('report.json', json.dumps(report, sort_keys=True, allow_nan=False))
        tmp.flush()
        os.fsync(tmp.fileno())
        tmp.seek(0)
        digest = sha256(tmp.read()).hexdigest()
        path = folder / f'{stamp(captured)}-{digest}.zip'
        os.link(tmp.name, path)  # Atomic publication, no replacement of earlier captures.
    return path


def as_of(cutoff, archive=ARCHIVE):
    """No live files or execution of historical code. Corruption never falls back silently."""
    limit = stamp(cutoff)
    path = max((p for p in Path(archive).glob('*.zip') if p.name.split('-')[0] <= limit), default=None)
    if path is None:
        raise LookupError('No weekly capture by this cutoff')
    timestamp, digest = path.stem.split('-', 1)
    with path.open('rb') as f:
        if sha256(f.read()).hexdigest() != digest:
            raise ValueError('Weekly snapshot checksum mismatch')
        f.seek(0)
        with ZipFile(f) as bundle:
            report = json.loads(bundle.read('report.json'))
            if report['version'] != 1 or stamp(datetime.fromisoformat(report['captured_at'])) != timestamp:
                raise ValueError('Invalid snapshot version or timestamp')
            for name, expected in report['files_sha256'].items():
                if sha256(bundle.read(name)).hexdigest() != expected:
                    raise ValueError(f'Snapshot member differs: {name}')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, default=ARCHIVE)
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('capture').add_argument('--data', type=Path, default=Path('data'))
    query = sub.add_parser('as-of')
    query.add_argument('cutoff', type=datetime.fromisoformat)
    query.add_argument('--firm', choices=weekly_sources.CIK)
    query.add_argument('--week')
    args = parser.parse_args()
    if args.command == 'capture':
        print(capture(args.data, args.archive))
        return
    report = as_of(args.cutoff, args.archive)
    if args.firm or args.week:
        for name in ('weeks', 'balances', 'actions', 'attribution'):
            report[name] = [r for r in report[name] if (not args.firm or r['firm'] == args.firm)
                            and (not args.week or r.get('week_end', r.get('date')) == args.week)]
        if not report['weeks']:
            parser.error('No matching period in this snapshot')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
