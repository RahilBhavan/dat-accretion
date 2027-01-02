"""Record the last IEX trade of each day for the fifteen listed securities. Streams the file and keeps a few hundred bytes.

IEX allows redistribution and commercial use if its credit line is shown (https://www.iex.io/legal/hist-data-terms, read
January 1, 2027). It keeps about five trading days, so a missed day is lost: each run retries every missing day.

The price is IEX's own last regular-hours trade of at least one round lot. It is NOT the official consolidated close.
`minutes_before_close` says how old it was at the close. Volume is IEX volume only, a small part of the market.

    python -m dat.iex [FILE]     # add every available day not yet in FILE (default data/iex_closes.csv)
"""
import csv
import json
import subprocess
import sys
import tempfile
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from dat.closes import LISTED as SYMBOLS, is_session

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'data/iex_closes.csv'
URL = 'https://marketdata.iex.io/equities/pcaps/{0:%Y}/{0:%m}/{0:%Y%m%d}_IEXTP1_TOPS1.6.pcap.gz'
ATTRIBUTION = ('Data provided for free by IEX. By accessing or using IEX Historical Data, you agree to the IEX Historical '
               'Data Terms of Use.')
FIELDS = ['date', 'symbol', 'last', 'minutes_before_close', 'last_size', 'odd_last', 'iex_volume', 'iex_trades', 'source']
NY = ZoneInfo('America/New_York')
EARLY = {date(2026, 12, 24), date(2027, 11, 26)}  # 13:00 closes; NYSE calendar


def close_time(day):
    return datetime(day.year, day.month, day.day, 13 if day in EARLY else 16, tzinfo=NY)


def available(day):
    done = subprocess.run(['curl', '-sI', '--max-time', '30', '-w', '%{http_code} %header{content-length}', '-o', '/dev/null',
                           URL.format(day)], capture_output=True, text=True, check=True)
    code, _, size = done.stdout.partition(' ')
    if code in ('403', '404'):
        return None
    if code != '200':
        raise RuntimeError(f'{day}: HTTP {code}')
    return int(size)


def build():
    binary = Path(tempfile.gettempdir()) / 'dat-iex-last'
    subprocess.run(['gcc', '-O2', '-Wall', '-Wextra', '-Werror', '-o', binary, HERE / 'iex_last.c'], check=True)
    return binary


def collect(day, binary):
    """pipefail matters: a dropped download must fail the day, not shorten it."""
    command = 'set -o pipefail; curl -sSf --retry 3 --max-time 7200 "$1" | zcat | "${@:2}"'
    cutoff = str(int(close_time(day).timestamp()) * 10**9)
    done = subprocess.run(['bash', '-c', command, 'iex', URL.format(day), binary, cutoff, *SYMBOLS], capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(f'{day}: {done.stderr.strip()[-300:]}')
    return rows(day, done.stdout)


def rows(day, output):
    *items, summary = [json.loads(line) for line in output.splitlines()]
    close = close_time(day)
    if datetime.fromtimestamp(summary['last_ns'] / 1e9, UTC) < close.astimezone(UTC):
        raise RuntimeError(f'{day}: the file ends before the close')
    for r in items:
        late = r['last_ns'] - int(close.timestamp()) * 10**9 if 'last' in r else None
        if late is not None and late > 0:
            raise RuntimeError(f"{day}: {r['symbol']} trade is after the close")
        gap = None if late is None else -late / 60e9
        yield {'date': day.isoformat(), 'symbol': r['symbol'], 'last': r.get('last', ''),
               'minutes_before_close': '' if gap is None else f'{gap:.6f}', 'last_size': r.get('last_size', ''),
               'odd_last': r.get('odd_last', ''), 'iex_volume': r['volume'], 'iex_trades': r['trades'], 'source': URL.format(day)}


def recorded(path):
    if not path.exists():
        return set()
    with path.open() as f:
        return {r['date'] for r in csv.DictReader(f)}


def append(path, new):
    path.parent.mkdir(parents=True, exist_ok=True)
    fresh = not path.exists()
    with path.open('a', newline='') as f:
        writer = csv.DictWriter(f, FIELDS, lineterminator='\n')
        if fresh:
            writer.writeheader()
        writer.writerows(new)


def main(path=OUT):
    path = Path(path)
    done, failed, binary = recorded(path), [], build()
    today = datetime.now(NY).date()
    for back in range(12, -1, -1):  # oldest first: it is the next to disappear
        day = today - timedelta(days=back)
        if not is_session(day) or day.isoformat() in done or not (size := available(day)):
            continue
        print(f'{day}: {size / 1e9:.1f} GB', flush=True)
        try:
            append(path, list(collect(day, binary)))
            print(f'{day}: recorded', flush=True)
        except RuntimeError as error:
            failed.append(str(error))
            print(error, file=sys.stderr, flush=True)
    return bool(failed)


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
