"""Weekday refresh (`python -m dat.refresh [data_dir]`): every step's main() in order. stdlib only.

One firm's trouble holds back only that firm (decision O15). A firm is held at its last good rows when its parser can't
read a new filing, when EDGAR has a 10-Q or 10-K for a period after its anchors (a person reanchors by hand, method.md),
or when its new rows fail the balances or engine step. The other firms still update. Held firms are listed in
data/behind.csv; the page, the memo and check.py say so. A network failure, a price failure or a failure no single firm
explains still stops the run: a source that is down is not an unread filing.
Exit codes: 0 done; 1 a step failed; 2 done, with at least one firm held.
"""
import csv, importlib, io, json, os, re, sys, datetime as dt
from dat.balances import read, write, read_behind, bmnr_s_bias, BEHIND_FIELDS, BMNR_PERIOD, SBET_PERIOD, Q3_PERIOD
from dat.parse_bmnr import merge_write
from dat.parse_mstr import ACTION_FIELDS, STATED_FIELDS

PARSERS = {'dat.parse_mstr': 'MSTR', 'dat.parse_bmnr': 'BMNR', 'dat.parse_sbet': 'SBET'}
INPUTS = ['dat.parse_mstr', 'dat.prices', 'dat.parse_bmnr', 'dat.parse_sbet']  # a new firm's parser goes here
MODEL = ['dat.balances', 'dat.engine']  # their failure may trace to one firm's new rows
OUTPUTS = ['dat.memo', 'dat.supply_share', 'dat.filings', 'dat.build_site', 'dat.fundamentals']
FILES = {'actions.csv': ACTION_FIELDS, 'stated.csv': STATED_FIELDS}
ROW_CLOSES = {'BMNR': ('BMNR', 'ETH'), 'SBET': ('SBET',)}  # closes a parser writes into its rows (undisclosed prices)
# (firm, CIK, period of the 10-Q the anchors come from: Strategy Q3 10-Q (9/30; class A cover, awards, preferred check); BitMine FY-end 10-K (8/31; its balance sheet and 11/04 cover give the S counts);
# SharpLink Q3 10-Q (9/30; its balance sheet and 11/03 cover extend SBET_BASIC, its award counts give SBET_AWARDS_Q3))
ANCHORS = [('MSTR', 1050446, Q3_PERIOD), ('BMNR', 1829311, BMNR_PERIOD), ('SBET', 1981535, SBET_PERIOD)]
URL = re.compile(r'https://www\.sec\.gov/[^\s)]+')


class StepFailed(Exception):
    """A step returned a non-zero code (its own output says why)."""


def last_weeks(data_dir):
    rows = read(os.path.join(data_dir, 'stated.csv'))
    return {f: max(r['week_end'] for r in rows if r['firm'] == f) for f, _, _ in ANCHORS}


# Record only reviewed same-period amendment accessions, with a reconciliation in the commit.
REVIEWED_AMENDMENTS = frozenset()


def newer(filings, period, reviewed=REVIEWED_AMENDMENTS):
    """Later periods and unreviewed amendments to the current anchor."""
    return [f for f in filings if f['period'] > period or (f['period'] == period and f.get('form','').endswith('/A')
                                               and f.get('accession') not in reviewed)]


def reanchor_filings():
    """Keep the later annual check for every issuer still eligible to advance."""
    from dat import edgar
    holds = []
    for firm, cik, period in ANCHORS:
        for form in ('10-Q', '10-K'):
            found = newer(edgar.filings(cik, form, since=period), period)
            if found:
                holds.extend((firm, f) for f in found)
                # The first quarterly hold already prevents this firm's refresh.
                break
    return holds


def step(name, data_dir):
    print(f'== {name}', flush=True)
    code = importlib.import_module(name).main(data_dir)
    if code:
        raise StepFailed(f'{name} exited {code}')


def source_down(e):
    """Network trouble, a garbled index or a missing close. dat.edgar wraps its network errors in RuntimeError; every
    price lookup raises LookupError with "no close" in it."""
    return isinstance(e, (OSError, RuntimeError, json.JSONDecodeError)) or (isinstance(e, LookupError) and 'no close' in str(e))


class Rows:
    """The CSVs a parser writes, plus prices.csv, as they were before the run, to put one firm back."""

    def __init__(self, data_dir):
        self.dir = data_dir
        self.before = self.now()

    def now(self):
        out = {}
        for name in [*FILES, 'staking.csv', 'prices.csv']:
            with open(os.path.join(self.dir, name), newline='') as f:
                out[name] = f.read()
        return out

    def put(self, files):
        for name, text in files.items():
            with open(os.path.join(self.dir, name), 'w', newline='') as f:
                f.write(text)

    @staticmethod
    def firm(files, name, firm):
        return [r for r in csv.DictReader(io.StringIO(files[name])) if r['firm'] == firm]

    def restore(self, firm):
        for name, fields in FILES.items():
            merge_write(os.path.join(self.dir, name), fields, firm, self.firm(self.before, name, firm))
        if firm == 'BMNR':
            self.put({'staking.csv': self.before['staking.csv']})
        if firm in ROW_CLOSES:  # the held rows were computed from these closes; a source can revise its history
            path = os.path.join(self.dir, 'prices.csv')
            last = max(r['week_end'] for r in self.firm(self.before, 'stated.csv', firm))
            old = {(r['date'], r['ticker']): r['close'] for r in csv.DictReader(io.StringIO(self.before['prices.csv']))
                   if r['ticker'] in ROW_CLOSES[firm] and r['date'] <= last}
            new = {(r['date'], r['ticker']): r['close'] for r in read(path)}
            write(path, ['date', 'ticker', 'close'],
                  [{'date': d, 'ticker': t, 'close': c} for (d, t), c in sorted({**new, **old}.items())])

    def changed(self):
        now = self.now()
        return [f for f, _, _ in ANCHORS if any(self.firm(now, n, f) != self.firm(self.before, n, f) for n in FILES)]


def model(data_dir):
    for name in MODEL:
        step(name, data_dir)
    bmnr_s_bias(data_dir)  # the memo needs it; raises when a BitMine release gave no staked ETH or yield


def run_model(data_dir, rows, held):
    """Balances and engine. If they fail, put back one changed firm at a time: the firm whose old rows make them pass is
    held. If no single firm explains the failure, it is raised as it was."""
    try:
        return model(data_dir)
    except Exception as e:
        if source_down(e):
            raise
        error = e
    for firm in rows.changed():
        new = rows.now()
        print(f'model failed ({error}); trying again with {firm} at its last good rows', flush=True)
        rows.restore(firm)
        try:
            model(data_dir)
        except Exception as e:
            if source_down(e):
                raise
            rows.put(new)
            continue
        url = max(rows.firm(new, 'stated.csv', firm), key=lambda r: r['week_end'])['filing_url']
        held[firm] = f'rows through {url} fail the checks: {error}'
        return
    raise error


def write_behind(data_dir, held, last, today=None):
    """data/behind.csv, one row per held firm. `since` is the day it was first held at this week."""
    today = (today or dt.datetime.now(dt.timezone.utc).date()).isoformat()
    old = {r['firm']: r for r in read_behind(data_dir)}
    out = []
    for firm in sorted(held):
        same = firm in old and old[firm]['last_week'] == last[firm]
        reason = ' '.join(held[firm].split())
        url = URL.search(reason)
        out.append({'firm': firm, 'last_week': last[firm], 'since': old[firm]['since'] if same else today,
                    'filing_url': url.group(0) if url else '', 'reason': reason[:400]})
    write(os.path.join(data_dir, 'behind.csv'), BEHIND_FIELDS, out)
    for r in out:
        print(f"held back: {r['firm']} at {r['last_week']} since {r['since']}: {r['reason']}")


def main(data_dir='data', *, model_only=False):
    before, rows, held = last_weeks(data_dir), Rows(data_dir), {}
    for name in INPUTS:
        try:
            step(name, data_dir)
        except Exception as e:
            if name not in PARSERS or source_down(e):
                raise
            held[PARSERS[name]] = f'{type(e).__name__}: {e}'
            print(f'{name}: {type(e).__name__}: {e}', flush=True)
    for firm, f in reanchor_filings():
        print(f"reanchor needed: {f['form']} {f['url']} ({firm}, period {f['period']}, filed {f['filed']})")
        held.setdefault(firm, f"reanchor needed: {f['form']} {f['url']} (period {f['period']}, filed {f['filed']})")
    for firm in held:
        rows.restore(firm)
    run_model(data_dir, rows, held)
    after = last_weeks(data_dir)
    write_behind(data_dir, held, after)  # before the outputs: the memo and the page read it
    for name in (() if model_only else OUTPUTS):
        step(name, data_dir)
    print('last week: ' + ', '.join(f'{f} {before[f]} -> {after[f]}' for f in after))
    return 2 if held else 0


def corrections(before, after):
    """Existing prices, deleted rows and backfills count. Ordinary daily appends do not."""
    from io import StringIO

    def records(text):
        return {(row['ticker'], row['date']): float(row['close'])
                for row in csv.DictReader(StringIO(text))}

    old, new = records(before), records(after)
    last = {}
    for ticker, day in old:
        last[ticker] = max(day, last.get(ticker, ''))
    return any(new.get(key) != price for key, price in old.items()) or any(
        day <= last.get(ticker, '') and (ticker, day) not in old for ticker, day in new)


if __name__ == '__main__':
    code = main(*sys.argv[1:])
    if code in (0, 2) and len(sys.argv) == 1 and not os.environ.get('CI'):
        from dat.weekly_archive import capture
        print(f'Local weekly snapshot: {capture()}')
    sys.exit(code)
