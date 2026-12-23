"""Weekday refresh (`python -m dat.refresh [data_dir]`): every step's main() in order. stdlib only.

One firm's trouble holds back only that firm (decision O15). A firm is held at its last good rows when its parser can't
read a new filing, when EDGAR has a 10-Q or 10-K for a period after its anchors (a person reanchors by hand, method.md),
or when its new rows fail the balances or engine step. The other firms still update. Held firms are listed in
data/behind.csv; the page, the memo and check.py say so. A network failure, a price failure or a failure no single firm
explains still stops the run: a source that is down is not an unread filing.
Exit codes: 0 done; 1 a step failed; 2 done, with at least one firm held.
"""
import importlib, json, os, re, sys, urllib.error, datetime as dt
from dat.balances import read, write, read_behind, BEHIND_FIELDS, BMNR_LATER, SBET_PERIOD, Q3_PERIOD
from dat.parse_bmnr import merge_write
from dat.parse_mstr import ACTION_FIELDS, STATED_FIELDS

PARSERS = {'dat.parse_mstr': 'MSTR', 'dat.parse_bmnr': 'BMNR', 'dat.parse_sbet': 'SBET'}
INPUTS = ['dat.parse_mstr', 'dat.prices', 'dat.parse_bmnr', 'dat.parse_sbet']  # a new firm's parser goes here
MODEL = ['dat.balances', 'dat.engine']  # their failure may trace to one firm's new rows
OUTPUTS = ['dat.memo', 'dat.filings', 'dat.build_site']
FILES = {'actions.csv': ACTION_FIELDS, 'stated.csv': STATED_FIELDS}
# (firm, CIK, period of the 10-Q the anchors come from: Strategy Q3 10-Q (9/30; class A cover, awards, preferred check); BitMine FY-end 10-K (8/31; its balance sheet and 11/04 cover give the S counts);
# SharpLink Q3 10-Q (9/30; its balance sheet and 11/03 cover extend SBET_BASIC, its award counts give SBET_AWARDS_Q3))
ANCHORS = [('MSTR', 1050446, Q3_PERIOD), ('BMNR', 1829311, BMNR_LATER[0][0]), ('SBET', 1981535, SBET_PERIOD)]
URL = re.compile(r'https://www\.sec\.gov/[^\s)]+')


class StepFailed(Exception):
    """A step returned a non-zero code (its own output says why)."""


def last_weeks(data_dir):
    rows = read(os.path.join(data_dir, 'stated.csv'))
    return {f: max(r['week_end'] for r in rows if r['firm'] == f) for f, _, _ in ANCHORS}


def newer(filings, period):
    """Filings whose report period is after `period` (the anchor's)."""
    return [f for f in filings if f['period'] > period]


def reanchor_filings():
    """[(firm, filing)] for each 10-Q/10-K (and /A) filed for a period after that firm's anchor."""
    from dat import edgar
    return [(firm, f) for firm, cik, period in ANCHORS for form in ('10-Q', '10-K')
            for f in newer(edgar.filings(cik, form, since=period), period)]


def step(name, data_dir):
    print(f'== {name}', flush=True)
    code = importlib.import_module(name).main(data_dir)
    if code:
        raise StepFailed(f'{name} exited {code}')


def source_down(e):
    """Network trouble or a garbled index. dat.edgar wraps its network errors in RuntimeError."""
    return isinstance(e, (OSError, RuntimeError, json.JSONDecodeError))


class Rows:
    """Every firm's rows as they were before the run, to put one firm back."""

    def __init__(self, data_dir):
        self.dir = data_dir
        self.before = self.now()
        with open(os.path.join(data_dir, 'staking.csv'), newline='') as f:
            self.staking = f.read()  # BitMine only

    def now(self):
        return {name: read(os.path.join(self.dir, name)) for name in FILES}

    def put(self, firm, rows):
        for name, fields in FILES.items():
            merge_write(os.path.join(self.dir, name), fields, firm, [r for r in rows[name] if r['firm'] == firm])

    def restore(self, firm):
        self.put(firm, self.before)
        if firm == 'BMNR':
            with open(os.path.join(self.dir, 'staking.csv'), 'w', newline='') as f:
                f.write(self.staking)

    def changed(self):
        now, firms = self.now(), [f for f, _, _ in ANCHORS]
        return [f for f in firms if any([r for r in now[n] if r['firm'] == f] != [r for r in self.before[n] if r['firm'] == f]
                                        for n in FILES)]


def model(data_dir):
    for name in MODEL:
        step(name, data_dir)


def run_model(data_dir, rows, held):
    """Balances and engine. If they fail, put back one changed firm at a time: the firm whose old rows make them pass is
    held. If no single firm explains the failure, it is raised as it was."""
    try:
        return model(data_dir)
    except Exception as e:
        if source_down(e):
            raise
        error = e
    staking = os.path.join(data_dir, 'staking.csv')
    for firm in rows.changed():
        new = rows.now()
        with open(staking, newline='') as f:
            new_staking = f.read()
        print(f'model failed ({error}); trying again with {firm} at its last good rows', flush=True)
        rows.restore(firm)
        try:
            model(data_dir)
        except Exception as e:
            if source_down(e):
                raise
            rows.put(firm, new)
            if firm == 'BMNR':
                with open(staking, 'w', newline='') as f:
                    f.write(new_staking)
            continue
        url = max((r for r in new['stated.csv'] if r['firm'] == firm), key=lambda r: r['week_end'])['filing_url']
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


def main(data_dir='data'):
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
    for name in OUTPUTS:
        step(name, data_dir)
    print('last week: ' + ', '.join(f'{f} {before[f]} -> {after[f]}' for f in after))
    return 2 if held else 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
