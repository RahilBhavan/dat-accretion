"""Strategy before the weekly ledger. Regenerate with python -m dat.history (EDGAR, cached)."""
import csv
import datetime as dt
import re
from collections import defaultdict
from pathlib import Path

from dat import edgar, parse_mstr

DATA = Path('data')


def read(name):
    with (DATA / name).open(newline='') as f:
        return list(csv.DictReader(f))


def write(name, rows):
    with (DATA / name).open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def amount(cell):
    v = cell.strip().replace(',', '').replace('$', '').strip()
    if v in ('—', '–', '-'):
        return 0
    return int(v.replace('(', '-').replace(')', ''))


def document(source):
    return parse_mstr.blocks(edgar.fetch(source['url']))


def statements(source, blocks):
    """Current-year column of cumulative cash flows, USD thousands. Cross-foot every financing line."""
    tables = [b for k, b in blocks if k == 'table']
    cash, = [amount(r[1]) for t in tables for r in t if r[0].lower() == 'cash and cash equivalents']
    statement, = [t for t in tables if len(t) > 15 and any(r[0].lower() == 'financing activities:' for r in t)]
    year = source['period'][:4]
    if not any(r[0].startswith(year) for r in statement[:5]):
        raise ValueError(f'Unexpected year column {year}')
    active = False
    amounts = {}
    for row in statement:
        label = row[0].lower()
        if label == 'financing activities:':
            active = True
        elif active and label.startswith('net cash'):
            if sum(amounts.values()) != amount(row[1]):
                raise ValueError(f"Financing lines do not sum at {source['period']}")
            break
        elif active:
            if label in amounts:
                raise ValueError(label)
            amounts[label] = amount(row[1])
    else:
        raise ValueError('No financing subtotal')
    for row in statement:
        if row[0].lower() in ('purchases of digital assets', 'proceeds from sale of digital assets'):
            amounts[row[0].lower()] = amount(row[1])
    return cash, amounts


# Later filings rename these cumulative lines. Subtract only comparable categories.
ALIASES = {
    'proceeds from convertible senior notes classified as debt': 'proceeds from convertible senior notes',
    'proceeds from convertible senior notes classified as equity': 'proceeds from convertible senior notes',
    'repayments of secured term loan': 'repayments of secured debt and third-party extinguishment costs',
    'repayments of secured term loan and third-party extinguishment costs': 'repayments of secured debt and third-party extinguishment costs',
    'payments to settle conversions of convertible senior notes': 'payments to settle conversions and redemption of convertible senior notes',
    'repayments of other long-term secured debt': 'principal payments of other long-term secured debt',
}


def quarter_btc(source, blocks, prior_buys):
    year = int(source['period'][:4])
    text = ' '.join(p for k, p in blocks if k == 'p')
    if year < 2022:
        buys = amount(re.search(r'purchased (?:a total of )?approximately ([\d,]+) bitcoin', text)[1])
        # Early reports give the balances in prose. Require the disclosed count in that document.
        held = {'2020-09-30': 38250, '2020-12-31': 70469, '2021-03-31': 91326,
                '2021-06-30': 105085, '2021-09-30': 114042, '2021-12-31': 124391}[source['period']]
        if f'{held:,} bitcoin' not in text:
            raise ValueError(source)
        return held, buys - prior_buys, 0
    values = {r[0].lower(): r for k, t in blocks if k == 'table' for r in t}
    if source['period'] == '2025-12-31':
        r = values['number of bitcoin held']
        return amount(r[1]), amount(r[2]) - prior_buys, 0
    held = amount(values['approximate number of bitcoins held'][1])
    bought = amount(values['approximate number of bitcoins purchased'][1])
    sold = amount(values.get('approximate number of bitcoins sold', ['', '0'])[1])
    return held, bought - (prior_buys if source['form'] == '10-K' else 0), sold


def quarters(sources, load=document):
    periods, actions = [], []
    prior, prior_url, balance = {}, '', 0
    for source in sources:
        if source['form'] == '8-K':
            continue
        day, url = source['period'], source['url']
        if day.endswith('03-31') or not prior_url:
            prior, prior_url, prior_buys = {}, '', 0
        blocks = load(source)
        cash, raw = statements(source, blocks)
        current = defaultdict(int)
        for label, value in raw.items():
            current[ALIASES.get(label, label)] += value
        # September 2026 moves the prior 'other' outflow into the principal line.
        # Keep both in one bucket instead of inventing a cash inflow on the old label.
        if day.startswith('2026'):
            for label in ('other financing outflows', 'principal payments of other long-term secured debt'):
                current['other financing outflows and secured principal payments'] += current.pop(label, 0)
        if day != '2020-06-30':
            held, bought, sold = quarter_btc(source, blocks, prior_buys)
            diff = held - (balance + bought - sold)
            if abs(diff) > 1:
                raise ValueError(f'{day}: BTC gap {diff}')
            for label in sorted(current.keys() | prior.keys()):
                usd = (current.get(label, 0) - prior.get(label, 0)) * 1000
                if usd:
                    actions.append(dict(period=day, category=label, usd=usd, filing_url=url, prior_url=prior_url))
            periods.append(dict(period=day, filed=source['filed'], bought=bought, sold=sold, held=held,
                                rounding=diff, cash_usd=cash * 1000, filing_url=url, prior_url=prior_url))
            balance = held
            prior_buys += bought
        prior, prior_url = current, url
    return periods, actions


def dollars(s):
    match = re.search(r'([\d,.]+)\s*(million|billion)', s, re.I)
    if not match:
        raise ValueError(s)
    return int(parse_mstr.money(*match.groups()))


def compact(s):
    return re.sub(r'\s+', '', s.lower())


def disclosure(src, kind, units, usd, held='', note=''):
    return dict(filed=src['filed'], action=kind, units=units, usd=usd, held=held, note=note,
                filing_url=src['exhibit'] or src['url'])


def reports(src, blocks):
    """Reported amounts, never add overlapping windows. The annual and quarterly tables control totals."""
    tables = [t for k, t in blocks if k == 'table']
    text = ' '.join(b if k == 'p' else ' '.join(' '.join(r) for r in b) for k, b in blocks)
    i = int(src['i'])
    if i == 130:
        shares = amount(re.search(r'and issued ([\d,]+) shares of class A common stock in the aggregate in settlement', text)[1])
        yield disclosure(src, '2027 notes converted', shares, '', note='Common shares issued')
    if i in (8, 14, 26, 72, 75, 82, 90, 97, 121):
        face = re.search(r'notes sold in the offering was (\$[\d,.]+ (?:million|billion))', text, re.I)[1]
        yield disclosure(src, 'Secured notes' if i == 26 else 'Convertible notes', '', dollars(face), note='Principal issued')
    if i in (116, 129, 148, 164, 190):
        symbol = {116: 'STRK', 129: 'STRF', 148: 'STRD', 164: 'STRC', 190: 'STRE'}[i]
        m = re.search(r'of ([\d,]+) shares of (?:its|a new class).{0,700}?net proceeds.{0,120}?\$([\d,.]+ (?:million|billion))', text, re.I)
        yield disclosure(src, symbol + ' offering', amount(m[1]), dollars(m[2]), note='Approximate net proceeds, USD')
    terms = {
        38: ('Secured loan', '$205.0 million term loan', 'Principal borrowed'),
        53: ('Loan payoff', '$161.0 million (the “Payoff Amount”)', 'Cash paid'),
        130: ('2027 notes', 'redeemed the remaining $0.1 million', 'Principal redeemed after conversions'),
        227: ('2029 notes', 'for approximately $1.38 billion in cash', 'Cash paid to retire $1.5 billion principal'),
    }
    if i in terms:
        kind, phrase, note = terms[i]
        if phrase not in text:
            raise ValueError(phrase)
        yield disclosure(src, kind, '', dollars(phrase), note=note)
    if i < 129:
        if i == 4:
            text = text[text.index('On September 14, 2020'):]
        matches = list(re.finditer(r'(purchased|acquired|sold|acquisition of) (?:approximately )?([\d,]+) (?:additional )?bitcoins?\b', text, re.I))
        held = re.findall(r'(?:holds?|held|purchased a total of) (?:an aggregate of )?(?:approximately )?([\d,]+) bitcoins?\b', text, re.I)
        if i == 48:
            held = re.findall(r'to approximately ([\d,]+) bitcoins as of December 27', text)
        for j, match in enumerate(matches):
            units = amount(match[2]) * (-1 if match[1].lower() == 'sold' else 1)
            end = amount(held[-1]) if held and j == len(matches)-1 else ''
            yield disclosure(src, 'BTC', units, dollars(text[match.end():match.end()+95]), end,
                             'Cumulative since July 1, includes August report' if i == 29 else '')
        if held and not matches:
            yield disclosure(src, 'BTC balance', '', '', amount(held[-1]))
        for m in re.finditer(r'sold an aggregate of ([\d,]+) (?:(MSTR|STRK) )?Shares (?:of Common Stock )?under.{0,125}?(?:net|gross) proceeds.{0,100}?\$([\d,.]+ (?:million|billion))', text, re.I):
            yield disclosure(src, (m[2] or 'MSTR') + ' ATM', amount(m[1]), dollars(m[3]), note='Gross proceeds, cumulative' if i == 69 else 'Net proceeds, windows may overlap')
        return
    for table in tables:
        if len(table) < 3:
            continue
        header = [compact(c) for c in table[1]]
        if 'aggregatebtcholdings' in header:
            dates = re.findall(parse_mstr.DATE, table[0][0])
            if len(dates) != 2:
                raise ValueError(table[0])
            start, end = map(parse_mstr.iso, dates)
            if (dt.date.fromisoformat(end) - dt.date.fromisoformat(start)).days > 14:
                continue  # quarter repeated alongside the latest week
            if not header[0].startswith('btcacquired') or not header[1].startswith('aggregatepurchaseprice'):
                raise ValueError(header)
            r = table[2]
            n = amount(r[0])
            scale = ' billion' if 'billion' in header[1] else ' million'
            yield disclosure(src, 'BTC' if n else 'BTC balance', n, dollars(r[1]+scale) if n else '',
                             amount(r[header.index('aggregatebtcholdings')]), end)
        elif any(h.startswith('sharessold') for h in header):
            index = next(j for j, h in enumerate(header) if h.startswith('netproceeds'))
            index += 1 - next(j for j, h in enumerate(header) if h.startswith('sharessold'))
            for r in table[2:]:
                if len(r) < 3:
                    continue
                symbol = re.search('STR[CDFK]|MSTR|Common', r[0])[0]
                units = amount(re.match(r'[0-9,–—-]+', r[1])[0])
                if units:
                    yield disclosure(src, ('MSTR' if symbol == 'Common' else symbol) + ' ATM',
                                     units, dollars(r[index] + ' million'), note='Net proceeds, ' + ' to '.join(re.findall(parse_mstr.DATE, ' '.join(table[0]))[:2]))
    if i in (214, 227):
        yield disclosure(src, 'BTC balance', '', '', amount(re.search(r'holds? (?:approximately )?([\d,]+) bitcoins?', text, re.I)[1]))


def events(sources, load=document):
    for s in sources:
        if s['form'] != '8-K':
            if int(s['i']) in (93, 118):
                text = ' '.join(p for k, p in load(s) if k == 'p')
                if s['i'] == '93':
                    matches = re.findall(r'settled conversion requests in respect of (\$[\d,.]+ million) in principal amount of the 2025 Convertible Notes during (.{1,40}?), resulting in the issuance of ([\d,]+) shares', text)
                    if len(matches) != 2:
                        raise ValueError(matches)
                    for principal, when, shares in matches:
                        yield disclosure(s, '2025 notes converted', amount(shares), dollars(principal), note='Principal, ' + when)
                    price = re.search(r'redeemed (\$[\d,.]+ million) aggregate principal amount of 2025 Convertible Notes', text)[1]
                    yield disclosure(s, '2025 notes redeemed', '', dollars(price), note='Remaining principal')
                else:
                    price = re.search(r'2028 Secured Notes at an aggregate redemption price of approximately (\$[\d,.]+ million)', text)[1]
                    yield disclosure(s, '2028 notes redeemed', '', dollars(price), note='September 2024 redemption price')
            if int(s['i']) in (62, 64, 68, 77, 86):
                text = ' '.join(p for k, p in load(s) if k == 'p')
                purchase = re.search(r'has purchased approximately ([\d,]+) bitcoins for (\$[\d,.]+ million)', text)
                held = re.search(r'we held approximately ([\d,]+) bitcoins that were acquired', text)
                yield disclosure(s, 'BTC', amount(purchase[1]), dollars(purchase[2]), amount(held[1]),
                                 'After quarter close, disclosed in ' + s['form'])
            continue
        blocks = load({**s, 'url': s['exhibit'] or s['url']})
        yield from reports(s, blocks)


# Quarterly control totals cover four intervals for which the transaction list is incomplete.
# Name the interval rather than assigning the difference to a fabricated trade.
GAPS = {'2021-01-22': '2020-12-31', '2021-03-01': '2021-03-31',
        '2021-08-24': '2021-06-30', '2024-05-01': '2024-03-31'}


def reconcile(events, periods):
    by_date = {q['period']: q for q in periods}
    balance = 0
    for r in events:
        r.update(change='', difference='', gap_period='', gap_url='')
        if not r['action'].startswith('BTC'):
            continue
        n = int(r['units'] or 0)
        if r['note'].startswith('Cumulative'):
            n = int(r['units']) - (balance - int(by_date['2021-06-30']['held']))
        if n:
            r['change'] = n
        balance += n
        if not r['held']:
            continue
        difference = int(r['held']) - balance
        r['difference'] = difference
        if r['filed'] in GAPS:
            period = GAPS[r['filed']]
            r.update(gap_period=period, gap_url=by_date[period]['filing_url'])
        elif abs(difference) > 1:
            raise ValueError(f"Unexplained BTC difference {difference} on {r['filed']}")
        balance = int(r['held'])
    # First week of the existing ledger includes a sale. Check the seam rather than counting it twice.
    first = next(r for r in read('stated.csv') if r['firm'] == 'MSTR')
    for r in read('actions.csv'):
        if r['firm'] == 'MSTR' and r['week_end'] == first['week_end'] and r['ticker'] == 'BTC':
            balance += int(r['units']) * (-1 if r['action'] == 'sell_coin' else 1)
    if abs(balance - int(first['coins'])) > 1:
        raise ValueError('History does not meet the weekly ledger')


def main():
    sources = read('history_sources.csv')
    periods, cash = quarters(sources)
    reports = list(events(sources))
    reconcile(reports, periods)
    write('history_quarters.csv', periods)
    write('history_cash.csv', cash)
    write('history_events.csv', reports)
    print(f'{len(periods)} quarters, {len(cash)} cash flows, {len(reports)} disclosures')


if __name__ == '__main__':
    main()
