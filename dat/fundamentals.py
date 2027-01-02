"""SEC Company Facts for the capital map. Keep each filing and fiscal span separate."""
import json
from pathlib import Path
from statistics import stdev
from dat.balances import read
from datetime import date
from dat.backers import FIRMS
from dat.edgar import client

BALANCE = {
    'assets': 'Assets', 'liabilities': 'Liabilities', 'cash': 'CashAndCashEquivalentsAtCarryingValue',
    'current': 'AssetsCurrent', 'due': 'LiabilitiesCurrent', 'crypto': 'CryptoAssetFairValue',
    'cost': 'CryptoAssetCost', 'restricted': 'CryptoAssetFairValueRestricted',
    'noncurrentCrypto': 'CryptoAssetFairValueNoncurrent',
}
FLOW = {
    'operations': 'NetCashProvidedByUsedInOperatingActivities',
    'investing': 'NetCashProvidedByUsedInInvestingActivities',
    'financing': 'NetCashProvidedByUsedInFinancingActivities',
    'capex': 'PaymentsToAcquirePropertyPlantAndEquipment',
    'purchases': 'PaymentForAcquisitionCryptoAsset', 'sales': 'ProceedsFromDisposalCryptoAsset',
    'dividends': 'PaymentsOfDividendsPreferredStock',
    'income': 'OperatingIncomeLoss', 'net': 'NetIncomeLoss',
    'mark': 'CryptoAssetUnrealizedGainLossOperating', 'loss': 'CryptoAssetUnrealizedLossOperating',
    'gain': 'CryptoAssetUnrealizedGainOperating', 'comp': 'ShareBasedCompensation',
    'revenue': 'Revenues', 'contract': 'RevenueFromContractWithCustomerExcludingAssessedTax',
}


def extract(facts, recent, cik):
    gaap = facts['facts']['us-gaap']
    if int(facts['cik']) != cik:
        raise ValueError('Company Facts CIK mismatch')
    reports = {}
    for i, form in enumerate(recent['form']):
        end = recent['reportDate'][i]
        if form not in ('10-Q', '10-K', '10-Q/A', '10-K/A') or end < '2025-01-01':
            continue
        acc = recent['accessionNumber'][i]
        url = f'https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace("-", "")}/{recent["primaryDocument"][i]}'
        reports[acc] = dict(end=end, form=form, filed=recent['filingDate'][i], url=url)
    for key, tag in {**BALANCE, **FLOW}.items():
        for r in gaap.get(tag, {}).get('units', {}).get('USD', []):
            report = reports.get(r['accn'])
            if not report or r['end'] != report['end'] or r['filed'] != report['filed']:
                continue
            start = r.get('start')
            if bool(start) != (key in FLOW):
                continue
            span = report.setdefault('spans', {}).setdefault(start, {})
            if span.setdefault(key, r['val']) != r['val']:
                raise ValueError(f'Conflicting {tag} in {r["accn"]}')
    results = {}
    for report in sorted(reports.values(), key=lambda x: x['filed']):
        spans = report.pop('spans', {})
        balance = spans.pop(None, {})
        if not balance.get('assets'):
            continue  # e.g. an amendment containing only Part III
        starts = [s for s, values in spans.items() if 'operations' in values]
        start = min(starts, default=None)
        days = (date.fromisoformat(report['end']) - date.fromisoformat(start)).days + 1 if start else None
        results[report['end']] = {**report, 'start': start, 'days': days, **balance, **spans.get(start, {})}
    if not results or max(results) < max(r['end'] for r in reports.values()):
        raise ValueError(f'No current balance sheet for CIK {cik}')
    return [results[k] for k in sorted(results, reverse=True)]


def market_context(prices, holders, end):
    """Trailing quarter proxy, measured at the statement date. No later quote or holder roll.

    Free prices skip some sessions. The window is the 63 sessions to the last price on or before the statement date. It needs
    a price within five days of each end and at least half the sessions. Volatility scales each move by the square root of
    the sessions it covers, so a gap does not count as one large day."""
    from dat.closes import previous_session
    result = {}
    if end in holders:
        result['managers'], result['units'] = holders[end]
    last = max((d for d in prices if d <= end), default=None)
    if last is None or (date.fromisoformat(end) - date.fromisoformat(last)).days > 5:
        return result
    days = [last]
    while len(days) < 64:
        if days[-1] <= '2025-04-02':
            return result  # before the price history starts
        days.append(previous_session(days[-1]))
    days.reverse()
    window = [(i, d, prices[d]) for i, d in enumerate(days) if d in prices]
    if len(window) < 32 or window[0][0] > 4:
        return result
    values = [p for _, _, p in window]
    if min(values) <= 0:
        raise ValueError('Nonpositive stock price')
    changes = [(b / a - 1) / (j - i) ** .5 for (i, _, a), (j, _, b) in zip(window, window[1:])]
    peak, drawdown = values[0], 0
    for price in values:
        peak = max(peak, price)
        drawdown = min(drawdown, price / peak - 1)
    return dict(result, first=window[0][1], last=last, close=values[-1], prices=len(values),
                change=values[-1] / values[0] - 1, drawdown=drawdown, dailyVol=stdev(changes))


def main(data_dir='data', output='site/fundamentals.json'):
    companies = {}
    capital = Path(data_dir) / 'capital'
    daily = read(capital / 'daily.csv')
    totals = read(capital / 'f13_totals.csv')
    for ticker, (cik, name, coin) in FIRMS.items():
        source = f'https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json'
        recent = json.loads(client.get(f'https://data.sec.gov/submissions/CIK{cik:010d}.json'))['filings']['recent']
        reports = extract(json.loads(client.get(source)), recent, cik)
        prices = {r['date']: float(r['close']) for r in daily if r['firm'] == ticker}
        holders = {r['period']: (int(r['managers']), int(r['units'])) for r in totals
                   if r['firm'] == ticker and r['instrument'] == 'common'}
        for report in reports:
            report['market'] = market_context(prices, holders, report['end'])
        companies[ticker] = dict(name=name, coin=coin, source=source, reports=reports)
        print(ticker, len(reports), reports[0]['end'], reports[0]['days'])
    path = Path(output)
    tmp = path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(dict(tags={**BALANCE, **FLOW}, companies=companies), indent=1, allow_nan=False) + '\n')
    tmp.replace(path)


if __name__ == '__main__':
    main()
