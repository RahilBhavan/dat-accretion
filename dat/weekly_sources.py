"""Re-extract the cited weekly ledger using only the supplied SEC document reader."""
from collections import Counter
from datetime import date
from hashlib import sha256
from pathlib import Path
import re

from dat import balances, parse_bmnr, parse_mstr, parse_sbet

CIK = {'MSTR': '1050446', 'BMNR': '1829311', 'SBET': '1981535'}
SEC = re.compile(r'https://www\.sec\.gov/Archives/edgar/data/(\d+)/(\d{18})/([\w.-]+\.html?)', re.I)
QUARTERS = (
    (balances.SBET_10Q, '2026-03-31', '2026-06-30'),
    (balances.SBET_10Q_Q3, '2026-06-30', '2026-09-30'),
)


def citations(actions, stated):
    """Validate issuer, accession and filing date before any file or network access."""
    docs, seen = {}, {}
    for row in stated + actions:
        firm, url, filed = row['firm'], row['filing_url'], row['filed']
        match = SEC.fullmatch(url)
        if not match or firm not in CIK or match[1] != CIK[firm]:
            raise ValueError(f'{firm} {row["week_end"]}: invalid filing_url {url!r}')
        acc = match[2]
        if date.fromisoformat(filed).isoformat() != filed or seen.setdefault(acc, (firm, filed)) != (firm, filed):
            raise ValueError(f'{firm} {acc}: conflicting filing metadata')
        docs[url] = dict(url=url, filed=filed, accession=f'{acc[:10]}-{acc[10:12]}-{acc[12:]}', firm=firm)
    return sorted(docs.values(), key=lambda f: (f['filed'], f['accession'], f['url']))


def verify_dates(docs, filings):
    """Use SEC submission metadata, including amendments, independently of the document text."""
    for firm, cik in CIK.items():
        index = {}
        for row in filings(cik):
            acc = row['accession']
            if index.setdefault(acc, row['filed']) != row['filed']:
                raise ValueError(f'{firm} {acc}: conflicting SEC filing dates')
        for doc in docs:
            if doc['firm'] == firm and index.get(doc['accession']) != doc['filed']:
                raise ValueError(f"{firm} {doc['accession']}: SEC submission missing or filing date differs")


def cached(root):
    def read(url):
        match = SEC.fullmatch(url)
        if not match:
            raise ValueError('Invalid SEC URL')
        return (Path(root) / match[2] / match[3]).read_bytes()
    return read


def compare(name, expected, actual, fields):
    """The same rows, with the ledger sorted by action, then ticker, within each firm and week.

    Attribution depends on that order, so a reordered ledger must fail even when every amount is right. Rows with the
    same action and ticker may come in either order: one filing can state them in several documents."""
    def rows(source):
        weeks = {}
        for r in source:
            weeks.setdefault((r['firm'], r['week_end']), []).append(r)
        return weeks
    ledger, parsed = rows(actual), rows(expected)
    for key in sorted(ledger.keys() | parsed.keys()):
        have, want = (Counter(tuple(str(r.get(k, '')) for k in fields) for r in side.get(key, [])) for side in (ledger, parsed))
        if have != want:
            diff = next(iter((have - want) or (want - have)))
            row = dict(zip(fields, diff))
            raise ValueError(f'{key[0]} {key[1]}: {name} differs from {row["filing_url"]} '
                             f'({row.get("action", "holdings")}, ledger {have[diff]}, parsed {want[diff]})')
        order = [(r.get('action', ''), r.get('ticker', '')) for r in ledger[key]]
        if order != sorted(order):
            raise ValueError(f'{key[0]} {key[1]}: {name} rows are not in ledger order')


def verify(actions, stated, prices, get):
    """Reparse cited documents. Filing dates come from the ledger, not the HTML."""
    hashes = {}

    def html(url):
        body = get(url)
        hashes[url] = sha256(body).hexdigest()
        return body.decode('utf-8', errors='replace')

    acts, holdings, releases, dividends, sharp = [], [], [], [], []
    for filing in citations(actions, stated):
        firm, url = filing['firm'], filing['url']
        text = html(url)
        if firm == 'MSTR':
            a, s = parse_mstr.parse(text, filing)
            acts.extend(a)
            holdings.extend(s)
        elif firm == 'BMNR':
            dividends.extend(parse_bmnr.dividends(parse_mstr.blocks(text), url, filing['filed']))
            previous = releases[-1][2]['week_end'] if releases else None
            try:
                parsed = parse_bmnr.parse(text, filing, url, previous)
            except parse_mstr.Skip:
                continue  # Dividend notices can lack a holdings table.
            releases.append((filing, url, parsed))
        else:
            sharp.append((filing, url, parse_sbet.parse(text, filing, url)))
    if not releases or not sharp:
        raise ValueError('Missing BitMine or SharpLink disclosures')
    a, s, _, stake = parse_bmnr.build(releases, dividends, prices)
    acts.extend(a)
    holdings.extend(s)
    equity = []
    for url, start, end in QUARTERS:
        labels = [date.fromisoformat(d).strftime('%B %-d, %Y') for d in (start, end)]
        equity.append((url, (start, end), parse_sbet.equity(html(url), url, *labels)))
    a, s, _ = parse_sbet.build(sharp, equity, prices)
    compare('actions.csv', acts + a, actions, parse_mstr.ACTION_FIELDS)
    compare('stated.csv', holdings + s, stated, parse_mstr.STATED_FIELDS)
    return hashes, {wk: f'{float(v):.1f}' for wk, v in stake.items()}
