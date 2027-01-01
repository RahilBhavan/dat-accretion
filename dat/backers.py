"""Who holds and funds digital asset treasuries (DATs): 13D/13G reports and resale prospectuses -> data/capital/. stdlib only.

Two sources, each read from the filing itself (docs/capital-map.md):
  resale.csv     the selling-holder table of a resale prospectus: every PIPE or note buyer the issuer registered. The
                 rows must add up to the total the same prospectus registers, to the share, or the build raises.
  ownership.csv  every structured Schedule 13D and 13G on the issuer since 2025-05-01, one row per reporting person.

People: a natural person is named only if they filed a 13D/13G on that issuer. Everyone else who is not an entity is
added up in one "Individuals" row per deal, so the project does not publish a list of private people.
"""
import csv, html.parser, json, os, re, sys
import datetime as dt
import xml.etree.ElementTree as ET
from decimal import Decimal
from dat.edgar import client, fetch, RAW

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'capital')
A = 'https://www.sec.gov/Archives/edgar/data'
SINCE = '2025-05-01'
FIRMS = {  # ticker: (CIK, name, coin)
    'MSTR': (1050446, 'Strategy', 'BTC'), 'BMNR': (1829311, 'BitMine', 'ETH'), 'SBET': (1981535, 'SharpLink', 'ETH'),
    'FWDI': (38264, 'Forward Industries', 'SOL'), 'HSDT': (1610853, 'Solana Company', 'SOL'),
    'DFDV': (1805526, 'DeFi Development', 'SOL'), 'UPXI': (1775194, 'Upexi', 'SOL'),
    'XXI': (2070457, 'Twenty One Capital', 'BTC'), 'ASST': (1920406, 'Strive', 'BTC'), 'NAKA': (1946573, 'Nakamoto', 'BTC'),
}
# offered: index of the "to be sold under this prospectus" cell after the name; total: what the prospectus registers.
RESALE = [
    dict(firm='SBET', deal='SBET-2025-05-PIPE', filed='2025-06-12', unit='shares', offered=1,
         url=f'{A}/1981535/000164117225014878/forms-3asr.htm', total=58_699_760 + 10_400_553 + 3_455_019 + 2_764_013,
         diff=1_530_612, why="footnote 17 adds Consensys's 34,000 shares and 1,496,612 pre-funded warrants from the May 20, "
                             "2025 offering, which the cover total leaves out",
         covers='PIPE shares and pre-funded warrants, plus the strategic advisor and placement agent warrants'),
    dict(firm='BMNR', deal='BMNR-2025-06-PIPE', filed='2025-07-28', unit='shares', offered=1,
         url=f'{A}/1829311/000164117225021194/forms-3asr.htm',
         total=45_113_714 + 11_006_444 + 3_192_620 + 1_231_945 + 129_375,
         diff=10_000, why='unexplained: the rows in the filing add to 10,000 more than its cover total (0.02%)',
         covers='PIPE shares and pre-funded warrants, plus the strategic advisor, placement agent and representative warrants'),
    dict(firm='FWDI', deal='FWDI-2025-09-PIPE', filed='2025-11-03', unit='shares', offered=2,
         url=f'{A}/38264/000168316825007923/forward_424b5-resale.htm', total=102_848_137, continues=True,
         covers='PIPE shares and pre-funded warrants, plus lead investor and advisor warrants'),
    dict(firm='HSDT', deal='HSDT-2025-09-PIPE', filed='2025-10-20', unit='shares', offered=2,
         url=f'{A}/1610853/000110465925100503/tm2528985-1_s3asr.htm', total=37_825_277 + 36_115_912 + 73_941_189 + 7_394_119,
         supplement_filed='2025-11-14', supplement=f'{A}/1610853/000110465925112792/tm2531232d3_424b7.htm',
         diff=4, why='rounding: the rows add to 4 more than the cover total once the November 14, 2025 supplement is applied',
         covers='PIPE shares, pre-funded warrants and one $10.134 warrant per share, plus advisor warrants'),
    dict(firm='DFDV', deal='DFDV-2025-04-NOTES-PIPE', filed='2025-05-21', unit='shares', offered=2,
         url=f'{A}/1805526/000121390025046229/ea0241653-s3a1_defi.htm', total=12_375_896,
         covers='shares behind the April 2025 convertible notes and warrants, and the May 2025 PIPE'),
    dict(firm='UPXI', deal='UPXI-2025-04-PIPE', filed='2025-06-23', unit='shares', offered=1,
         url=f'{A}/1775194/000147793225004766/upxi_424b3.htm', total=43_859_649,
         covers='PIPE shares and pre-funded warrants'),
    dict(firm='ASST', deal='ASST-2025-05-PIPE', filed='2025-10-10', unit='shares', offered=2,
         url=f'{A}/1920406/000114036125037938/ny20056805x1_424b7.htm', total=1_283_904_392,
         covers='PIPE shares, pre-funded warrants and warrants, plus 170,704,405 shares held by earlier Strive owners'),
    dict(firm='NAKA', deal='NAKA-2025-05-PIPE', filed='2025-09-15', unit='shares', offered=2,
         url=f'{A}/1946573/000121390025087372/ea0257133-s3asr_kindly.htm', total=357_158_501 + 133_100_773 + 100_000_000, continues=True,
         covers='PIPE shares and pre-funded warrants, advisor shares, and shares behind the convertible note'),
    dict(firm='XXI', deal='XXI-2025-04-NOTES', filed='2026-04-07', unit='notes_usd', offered=2,
         url=f'{A}/2070457/000121390026040725/ea0285344-424b3_twenty.htm', total=464_045_000,
         covers='principal amount of the 1.00% convertible notes due 2030'),
]
HEAD = re.compile(r'(?i)^name of (the )?(selling|share|registered)')
ENTITY = re.compile(
    r"(?i)\b(l\.?\s?p\.?|l\.?l\.?c\.?|l\.?l\.?l\.?p|llp|inc|corp|corporation|company|co|ltd|limited|fund|funds|partners|partnership|"
    r"capital|holdings?|ventures?|management|investments?|investors|group|bank|trading|securities|master|s\.?p\.?c|sp|spv|pte|"
    r"gmbh|ug|ag|s\.?a|bv|b\.?v|plc|foundation|labs?|advisors?|partners\.|opportunities|affiliated|entities|feeder|series|"
    r"consulting|psc|anstalt|s\.? de r|dao|enterprises|financial|digital|solutions|systems|technolog\w+|ira|plan|sicav|"
    r"alliance|protocol|network|strategies|pllc|nv|oy|ab|as|sarl|scsp|company\.|llc\.|office|ltda|fze|dmcc|est)\b\.?")
TRUST = re.compile(r'(?i)\b(trust|ttee|trustee|revocable|irrevocable|family|estate|jtwros|ira|roth|401k)\b')


class Tables(html.parser.HTMLParser):
    """Every <table> as rows of cell text, in document order; superscript footnote digits are dropped."""

    def __init__(self):
        super().__init__()
        self.tables, self.stack, self.sup = [], [], 0

    def handle_starttag(self, tag, attrs):
        if tag == 'table':
            self.stack.append([])
        elif tag == 'tr' and self.stack:
            self.stack[-1].append([])
        elif tag in ('td', 'th') and self.stack and self.stack[-1]:
            self.stack[-1][-1].append('')
        elif tag == 'sup':
            self.sup += 1

    def handle_endtag(self, tag):
        if tag == 'table' and self.stack:
            self.tables.append(self.stack.pop())
        elif tag == 'sup':
            self.sup = max(0, self.sup - 1)

    def handle_data(self, data):
        if not self.sup and self.stack and self.stack[-1] and self.stack[-1][-1]:
            self.stack[-1][-1][-1] += data


def tables(html_text):
    """[[row, ...], ...]; a row is its non-empty cells, whitespace collapsed, lone $ and % cells dropped."""
    p = Tables()
    p.feed(html_text)
    out = []
    for t in p.tables:
        rows = [[re.sub(r'[\s\u200b\ufeff]+', ' ', c).strip() for c in r] for r in t]
        out.append([r for r in ([c for c in r if c and c not in ('$', '%', ')', '(')] for r in rows) if r])
    return out


def clean_name(s):
    s = re.sub(r'^\d+\.\s+', '', s)                       # "12. Pantera ..." row numbers
    s = re.sub(r'(\s*\(\s*\d+\s*\)[\s,]*)+$', '', s)      # trailing "(12)", "(3)(4)"
    return re.sub(r'\s+', ' ', s.replace('\u2019', "'")).strip(' *\u2020')


NUM = re.compile(r'^\$?[\d,]+(\.\d+)?$|^[\u2014\u2013-]+$')


def number(s):
    return 0 if re.fullmatch(r'[\u2014\u2013-]+', s) else int(Decimal(s.replace(',', '').replace('$', '')))


def resale_rows(html_text, spec):
    """[(holder, units)] from the prospectus's selling-holder table and its continuations on later pages."""
    out, width = [], None
    for t in tables(html_text):
        head = next((i for i, r in enumerate(t) if any(HEAD.match(c) for c in r)), None)
        # Continuation pages repeat the header row, except in the prospectuses marked `continues`.
        if head is None and not (width and spec.get('continues')):
            continue
        for r in t[head + 1 if head is not None else 0:]:
            if re.fullmatch(r'\d+\.', r[0]):
                r = r[1:]
            if len(r) < 2 or HEAD.match(r[0]) or re.match(r'(?i)totals?\b', r[0]):
                continue
            name, cells = clean_name(r[0]), r[1:]
            # A holder row has a name, then a share count, then the columns the prospectus repeats for every holder.
            if not re.search(r'[A-Za-z]{2}', name) or not NUM.match(cells[0]) or len(cells) <= spec['offered']:
                continue
            if not NUM.match(cells[spec['offered']]):
                continue
            if width is None:
                width = len(cells)
            if abs(len(cells) - width) > 2:
                continue
            out.append((name, number(cells[spec['offered']])))
    return out


def is_person(name):
    return bool(TRUST.search(name)) or not ENTITY.search(re.sub(r'\(.*?\)', '', name))


def same_person(name, named):
    """True when a 13D/13G filer has this first and last name ("Joseph Lubin" is "Joseph Michael Lubin")."""
    w = name.lower().replace('.', '').split()
    return any(w == n or (len(w) > 1 and len(n) > 1 and (w[0], w[-1]) == (n[0], n[-1]))
               for n in (x.lower().replace('.', '').split() for x in named))


def parse_resale(spec, named=()):
    """CSV rows for one prospectus. Raises unless the holders add up to the registered total."""
    rows = resale_rows(fetch(spec['url']), spec)
    if spec.get('supplement'):  # a later supplement replaces a holder's row, or adds a holder
        key = lambda n: re.sub(r'[^a-z0-9]', '', n.lower())
        new = {key(n): (n, u) for n, u in resale_rows(fetch(spec['supplement']), spec)}
        rows = [new.pop(key(n), (n, u)) for n, u in rows] + list(new.values())
    got = sum(u for _, u in rows)
    if got != spec['total'] + spec.get('diff', 0):
        raise ValueError(f"{spec['deal']}: {len(rows)} holders sum to {got:,}; the prospectus registers "
                         f"{spec['total']:,} (difference {got - spec['total']:+,}, expected {spec.get('diff', 0):+,}): {spec['url']}")
    out, people, held = [], 0, 0
    base = {'firm': spec['firm'], 'deal': spec['deal'], 'filed': spec['filed'], 'unit': spec['unit'],
            'filing_url': spec['url']}
    for name, units in rows:
        if is_person(name) and not same_person(name, named):
            people, held = people + 1, held + units
        else:
            out.append({**base, 'holder': name, 'holders': 1, 'units': units})
    out.sort(key=lambda r: (-r['units'], r['holder']))
    if people:
        out.append({**base, 'holder': 'Individuals and family trusts', 'holders': people, 'units': held})
    return out


def tag(e):
    return e.tag.split('}')[-1]


def submissions(cik):
    """The issuer's filing index, cached for the day under data/raw/submissions/."""
    path = os.path.join(RAW, 'submissions', f'{cik}-{dt.date.today()}.json')
    if not os.path.exists(path):
        body = client.get(f'https://data.sec.gov/submissions/CIK{cik:010d}.json')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f:
            f.write(body)
    with open(path) as f:
        return json.load(f)['filings']['recent']


def iso(s):
    return dt.datetime.strptime(s.strip(), '%m/%d/%Y').date().isoformat()


def parse_13dg(xml_text, cik):
    """{'event', 'persons': [...], 'purpose'} for a filing about issuer `cik`; None when the issuer is another company."""
    root = ET.fromstring(xml_text)
    first = {}
    for e in root.iter():
        first.setdefault(tag(e), (e.text or '').strip())
    issuer = first.get('issuerCIK') or first.get('issuerCik')
    if not issuer:
        raise ValueError('Schedule 13D/G without an issuer CIK')
    if int(issuer) != cik:
        return None  # the DAT is the filer here, reporting its own stake in another company
    persons = []
    for e in root.iter():
        if tag(e) not in ('reportingPersonInfo', 'coverPageHeaderReportingPersonDetails'):
            continue
        g = {}
        for c in e.iter():
            g.setdefault(tag(c), (c.text or '').strip())
        shares = g.get('aggregateAmountOwned') or g.get('reportingPersonBeneficiallyOwnedAggregateNumberOfShares')
        pct = g.get('percentOfClass') or g.get('classPercent')
        if shares is None or pct is None:
            raise ValueError(f'Schedule 13D/G reporting person without shares or percent: {g}')
        persons.append({'holder': re.sub(r'\s+', ' ', g['reportingPersonName']), 'units': int(Decimal(shares or 0)),
                        'percent': pct, 'type': g.get('typeOfReportingPerson', '')})
    if not persons:
        raise ValueError('Schedule 13D/G without a reporting person')
    event = first.get('dateOfEvent') or first.get('eventDateRequiresFilingThisStatement')
    return {'event': iso(event), 'persons': persons, 'purpose': re.sub(r'\s+', ' ', first.get('transactionPurpose', ''))}


def ownership(firm):
    cik = FIRMS[firm][0]
    r, out = submissions(cik), []
    for filed, form, acc in zip(r['filingDate'], r['form'], r['accessionNumber']):
        if filed < SINCE or not form.startswith('SCHEDULE 13'):
            continue
        base = f'{A}/{cik}/{acc.replace("-", "")}'
        got = parse_13dg(fetch(f'{base}/primary_doc.xml'), cik)
        if got is None:
            continue
        for p in got['persons']:
            out.append({'firm': firm, 'form': form.replace('SCHEDULE ', ''), 'filed': filed, 'event': got['event'],
                        **p, 'filing_url': f'{base}/xslSCHEDULE_{form[9:12]}_X0{"2" if filed >= "2026-03-16" else "1"}/primary_doc.xml'})
    return out


def write(name, rows, fields):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name)
    with open(path + '.tmp', 'w', newline='') as f:
        w = csv.DictWriter(f, fields, lineterminator='\n')
        w.writeheader()
        w.writerows(rows)
    os.replace(path + '.tmp', path)
    print(f'{name}: {len(rows)} rows')


def main():
    own = [row for firm in FIRMS for row in ownership(firm)]
    named = {}
    for r in own:
        named.setdefault(r['firm'], set()).add(r['holder'])
    resale, bad = [], 0
    for spec in RESALE:
        try:
            rows = parse_resale(spec, named.get(spec['firm'], set()))
        except ValueError as e:
            print('FAIL', e)
            bad += 1
            continue
        n, gap = sum(r['holders'] for r in rows), spec.get('diff')
        print(f"{spec['deal']}: {n} holders = {spec['total']:,} {spec['unit']} registered"
              f"{f' {gap:+,} ({spec["why"]})' if gap else ''}; "
              f"{rows[-1]['holders'] if rows[-1]['holder'].startswith('Individuals') else 0} individuals grouped")
        resale += rows
    if bad:
        return 1
    write('ownership.csv', own, ['firm', 'form', 'filed', 'event', 'holder', 'units', 'percent', 'type', 'filing_url'])
    write('resale.csv', resale, ['firm', 'deal', 'filed', 'holder', 'holders', 'units', 'unit', 'filing_url'])
    return 0


if __name__ == '__main__':
    sys.exit(main())
