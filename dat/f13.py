"""SEC bulk 13F data -> data/capital/f13_holders.csv and f13_totals.csv. stdlib only.

A 13F lists a manager's long positions in US-listed stock, options and convertible notes at quarter end, filed up to 45 days
later. It leaves out short positions, swaps, most preferred stock, and managers under $100 million. So it shows who
reported a position, not their net exposure.

SEC publishes every 13F filed in a three-month window as one zip (about 100 MB). Each is cached in data/raw/13f/ and read
in its own process. Per manager and quarter, a RESTATEMENT replaces what came before; NEW HOLDINGS adds to it.
f13_totals.csv counts every manager; f13_holders.csv keeps the largest KEEP per firm, instrument and quarter, plus every
manager in GROUPS (dat/investors.py) so an investor's page is complete.
"""
import collections, csv, io, os, re, statistics, sys, urllib.request, zipfile
from concurrent.futures import ProcessPoolExecutor
import datetime as dt
from dat.backers import write
from dat.edgar import RAW, UA
from dat.investors import group_of

csv.field_size_limit(10 ** 9)
DIR = os.path.join(RAW, '13f')
BASE = 'https://www.sec.gov/files/'
ZIPS = [  # filing windows; a quarter's 13Fs fall in the window that starts two months after it ends
    'structureddata/data/form-13f-data-sets/01jun2025-31aug2025_form13f.zip',
    'structureddata/data/form-13f-data-sets/01sep2025-30nov2025_form13f.zip',
    'structureddata/data/form-13f-data-sets/01dec2025-28feb2026_form13f.zip',
    'structureddata/data/form-13f-data-sets/01mar2026-31may2026_form13f.zip',
    'datastandardsinnovation/data/form-13f-data-sets/01jun2026-31aug2026_form13f.zip',
    'datastandardsinnovation/data/form-13f-data-sets/01sep2026-30nov2026_form13f.zip',
]
QUARTERS = ['2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30']
KEEP = 40
# CUSIP -> (firm, instrument). Read from the filings' own issuer and class text; option lines use the 9xx variants.
COMMON = {'594972408': 'MSTR', '09175A206': 'BMNR', '820014405': 'SBET', '820014108': 'SBET', '349862409': 'FWDI', '349862300': 'FWDI',
          '349932103': 'FWDI', '42328V876': 'HSDT', '42328V884': 'HSDT', '42328V801': 'HSDT', '42328V603': 'HSDT',
          '47100L301': 'DFDV', '47100L202': 'DFDV', '39959A205': 'UPXI', '90138L109': 'XXI', 'G4491L104': 'XXI',
          '04541A204': 'ASST', '04541A105': 'ASST', '862945102': 'ASST', '862945300': 'ASST', '49457M106': 'NAKA',
          '49457M205': 'NAKA'}
NOTES = {c: 'MSTR' for c in ('594972AC5', '594972AE1', '594972AJ0', '594972AL5', '594972AN1', '594972AQ4', '594972AR2',
                             '594972AS0', '594972AT8', '594972AU5')} | {'47100LAB9': 'DFDV'}
PREFERRED = {'594972853': 'MSTR', '862945201': 'ASST', '594972861': 'MSTR', '594972879': 'MSTR', '594972887': 'MSTR'}
WARRANTS = {'47100L111': 'DFDV', '49457M114': 'NAKA'}
PREFIX = {c[:6]: f for m in (COMMON, NOTES, PREFERRED, WARRANTS) for c, f in m.items()}


def instrument(cusip, putcall):
    """(firm, instrument), or None for a security of another issuer. An unlisted CUSIP of our issuers raises."""
    firm = PREFIX.get(cusip[:6])
    if firm is None:
        return None
    if putcall in ('Put', 'Call'):
        return firm, putcall.lower()
    for m, name in ((COMMON, 'common'), (NOTES, 'convertible'), (PREFERRED, 'preferred'), (WARRANTS, 'warrant')):
        if cusip in m:
            return firm, name
    if re.fullmatch(r'\w{6}9[05]\d', cusip):  # an option CUSIP with the put/call box left blank
        return firm, 'call' if cusip[7] == '0' else 'put'
    raise ValueError(f'unknown CUSIP {cusip} for {firm}')


def tsv(zf, name):
    member = next(n for n in zf.namelist() if n.endswith(name))
    return csv.DictReader(io.TextIOWrapper(zf.open(member), 'utf-8', errors='replace'), delimiter='\t')


def day(s):
    return dt.datetime.strptime(s, '%d-%b-%Y').date().isoformat()


def read_zip(path, periods=QUARTERS):
    """[{cik, manager, period, filed, accession, restatement, lines: {(firm, instrument): [units, value]}}]"""
    zf = zipfile.ZipFile(path)
    want = re.compile(b'|'.join(p.encode() for p in PREFIX), re.I).search
    member = next(n for n in zf.namelist() if n.endswith('INFOTABLE.tsv'))
    lines = {}
    with zf.open(member) as f:
        cols = f.readline().decode().rstrip('\r\n').split('\t')
        ix = {c: i for i, c in enumerate(cols)}
        for raw in f:
            if not want(raw):  # skip the 99.9% of rows about other issuers before parsing
                continue
            c = raw.decode('utf-8', errors='replace').rstrip('\r\n').split('\t')
            key = instrument(c[ix['CUSIP']].strip().upper(), c[ix['PUTCALL']].strip().title())
            if key is None:
                continue
            cell = lines.setdefault(c[ix['ACCESSION_NUMBER']], {}).setdefault(key, [0, 0])
            cell[0] += int(float(c[ix['SSHPRNAMT']] or 0))
            cell[1] += int(float(c[ix['VALUE']] or 0))
    # Every filing is kept, with or without our issuers: a restatement that drops a position must still remove it.
    cover = {r['ACCESSION_NUMBER']: r for r in tsv(zf, 'COVERPAGE.tsv')}
    out = []
    for r in tsv(zf, 'SUBMISSION.tsv'):
        period = day(r['PERIODOFREPORT'])
        if period not in periods or not r['SUBMISSIONTYPE'].startswith('13F-HR'):
            continue
        a = r['ACCESSION_NUMBER']
        c = cover[a]
        out.append({'cik': int(r['CIK']), 'manager': re.sub(r'\s+', ' ', c['FILINGMANAGER_NAME']).strip(), 'period': period,
                    'filed': day(r['FILING_DATE']), 'accession': a, 'lines': lines.get(a, {}),
                    'adds': r['SUBMISSIONTYPE'] == '13F-HR/A' and c['AMENDMENTTYPE'].strip().upper() == 'NEW HOLDINGS'})
    return out


def positions(filings):
    """{(cik, period): {'manager', 'accession', 'lines'}} after amendments, applied in filing order."""
    book = {}
    for f in sorted(filings, key=lambda f: (f['filed'], f['accession'])):
        key = (f['cik'], f['period'])
        if f['adds'] and key in book:
            for k, (u, v) in f['lines'].items():
                cell = book[key]['lines'].setdefault(k, [0, 0])
                book[key]['sources'].setdefault(k, []).append(f['accession'])
                cell[0] += u
                cell[1] += v
        else:
            book[key] = {'manager': f['manager'], 'accession': f['accession'],
                         'sources': {k: [f['accession']] for k in f['lines']},
                         'lines': {k: list(v) for k, v in f['lines'].items()}}
    return book


def download():
    os.makedirs(DIR, exist_ok=True)
    out = []
    for z in ZIPS:
        path = os.path.join(DIR, z.split('/')[-1])
        if not os.path.exists(path):
            with urllib.request.urlopen(urllib.request.Request(BASE + z, headers={'User-Agent': UA}), timeout=120) as r:
                size = int(r.headers['Content-Length'])
                with open(path + '.part', 'wb') as f:
                    while chunk := r.read(1 << 20):
                        f.write(chunk)
            if os.path.getsize(path + '.part') != size:
                raise RuntimeError(f'SEC 13F download cut short: {z}')
            os.replace(path + '.part', path)
        out.append(path)
    return out


def citations(cik, accessions):
    urls = [f"https://www.sec.gov/Archives/edgar/data/{cik}/{a.replace('-', '')}/{a}-index.htm"
            for a in accessions]
    return {'filing_url': urls[0], 'additional_filings': ' '.join(urls[1:])}


def main():
    with ProcessPoolExecutor(max_workers=min(6, os.cpu_count() or 1)) as pool:
        filings = [f for part in pool.map(read_zip, download()) for f in part]
    book = positions(filings)
    rows = [{'firm': firm, 'instrument': ins, 'period': period, 'manager': b['manager'], 'cik': cik, 'units': u, 'value': v,
             'group': group_of(b['manager']) or '',
             **citations(cik, b['sources'][firm, ins])}
            for (cik, period), b in book.items() for (firm, ins), (u, v) in b['lines'].items() if u]
    by = collections.defaultdict(list)
    for r in rows:
        by[r['firm'], r['instrument'], r['period']].append(r)
    keep, totals = [], []
    for k in sorted(by):
        rs = sorted(by[k], key=lambda r: (-r['units'], r['cik']))
        # One price for all managers: the median of value / units, so one filer's unit error cannot move a dollar figure.
        price = statistics.median(r['value'] / r['units'] for r in rs)
        totals.append(dict(zip(('firm', 'instrument', 'period'), k)) | {
            'managers': len(rs), 'units': sum(r['units'] for r in rs), 'median_price': f'{price:.4f}'})
        keep += [r for i, r in enumerate(rs) if i < KEEP or r['group']]
    write('f13_holders.csv', [{k: v for k, v in r.items() if k != 'value'} for r in keep],
          ['firm', 'instrument', 'period', 'manager', 'cik', 'units', 'group', 'filing_url', 'additional_filings'])
    write('f13_totals.csv', totals, ['firm', 'instrument', 'period', 'managers', 'units', 'median_price'])
    return 0


if __name__ == '__main__':
    sys.exit(main())
