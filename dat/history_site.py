"""Offline archive built from filed dollars, BTC controls and the weekly ledger."""
from html import escape
from pathlib import Path

from dat.history import read


def number(value):
    return f'{int(value):,}' if value != '' else ''


def money(value):
    if value == '':
        return ''
    return ('−' if int(value) < 0 else '') + '$' + number(abs(int(value)))


def link(url, label):
    return f'<a href="{escape(url)}">{escape(label)}</a>'


def quarter(q, cash):
    sources = link(q['filing_url'], q['period'])
    if q['prior_url']:
        sources += ' · ' + link(q['prior_url'], 'prior filing')
    lines = ''.join(f'<div><dt>{escape(r["category"].capitalize().replace('class a ', 'Class A '))}</dt><dd>{money(r["usd"])}</dd></div>'
                    for r in cash if r['period'] == q['period'])
    return f'''<details class="fold"><summary><span>{q['period']}</span><span>{number(q['held'])} BTC</span></summary>
<p>Bought {number(q['bought'])} BTC · Sold {number(q['sold'])} BTC · Cash and equivalents {money(q['cash_usd'])}</p>
<dl>{lines}</dl><p class="note">Source · {sources}</p></details>'''


def event(r):
    quantity = number(r['units'])
    kind, note = r['action'], r['note']
    if kind == 'BTC':
        kind = 'BTC sold' if int(r['units']) < 0 else 'BTC bought'
        quantity = number(abs(int(r['units'])))
    elif kind == 'BTC balance':
        quantity = ''
    if r['held']:
        note = ' · '.join(filter(None, [note, number(r['held']) + ' BTC held']))
    if r['gap_period']:
        note += ' · ' + number(r['difference']) + ' BTC gap'
    elif r['difference'] and int(r['difference']):
        note += ' · Rounding difference ' + number(r['difference']) + ' BTC'
    return f'''<li>{link(r['filing_url'], r['filed'])}<span>{escape(kind)}</span><b>{quantity}</b>
<b>{money(r['usd'])}</b><small>{escape(note)}</small></li>'''


def weekly():
    labels = {'issue_common': 'Common issued', 'retire_pref': 'STRC retired', 'buy_coin': 'BTC bought',
              'sell_coin': 'BTC sold', 'carry': 'Carry', 'issue_pref': 'Preferred issued', 'buyback_common': 'Common retired'}
    for r in read('actions.csv'):
        if r['firm'] == 'MSTR':
            yield dict(r, action=labels[r['action']], held='', difference='', gap_period='',
                       units='' if r['action'] == 'carry' else r['units'],
                       note='Period ending ' + r['week_end'] + (' · Preferred units in USD of claims' if 'pref' in r['action'] else ''))


def render():
    qs, cash = read('history_quarters.csv'), read('history_cash.csv')
    events = read('history_events.csv')
    gaps = ''.join(f'<li>{link(r["gap_url"], r["gap_period"])} · {number(r["difference"])} BTC '
                   f'before the {link(r["filing_url"], r["filed"])} update</li>' for r in events if r['gap_period'])
    gaps_by_period = {r['gap_period']: number(r['difference']) for r in events if r['gap_period']}
    coverage = ''.join(f'<tr><th scope="row">{link(r["filing_url"], r["period"])}</th>'
                       f'<td>{number(r["held"])}</td><td>{gaps_by_period.get(r["period"], "None flagged")}</td>'
                       '<td>Quarter only</td><td>Aggregate only</td></tr>' for r in qs)
    events.extend(weekly())
    events.sort(key=lambda r: r['filed'])
    years = sorted({r['filed'][:4] for r in events})
    nav = ''.join(f'<a href="#y{y}">{y}</a>' for y in years)
    sections = []
    for y in years:
        quarters = ''.join(quarter(q, cash) for q in qs if q['period'].startswith(y))
        actions = ''.join(event(r) for r in events if r['filed'].startswith(y))
        sections.append(f'''<section id="y{y}"><h2>{y}</h2>
        <h3>Quarter-end holdings and cash flows</h3>{quarters or '<p>No quarter filed yet.</p>'}
        <h3>Disclosures filed in {y}</h3>
        <ol><li class="labels"><span>Filing</span><span>Action</span><b>Units</b><b>USD</b></li>{actions}</ol>
        <a href="#top">Back to years ↑</a></section>''')
    files = ' · '.join(link('data/' + name + '.csv', label) for name, label in [
        ('history_quarters', 'Quarterly balances'), ('history_cash', 'Cash flows'), ('history_events', 'Early disclosures'),
        ('history_sources', 'Filing index'), ('actions', 'Weekly actions, all firms')])
    return f'''<!doctype html>
<!-- design-owner: rahil-design because this is Rahil's public research archive. Proofline 1.0.0 -->
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Strategy bitcoin holdings, financing records and quarterly coverage since 2020.">
<title>Strategy’s bitcoin and financing history since 2020</title>
<link rel="icon" href="icon.svg"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="history.css"></head>
<body id="top"><main>
<a class="brand" href="index.html">← DAT Accretion</a>
<h1>Strategy’s bitcoin purchases and financing</h1>
<p class="dek">Strategy reported its first {number(events[0]['units'])} BTC on {events[0]['filed']}. Follow the purchases, stock sales and borrowing through {events[-1]['filed']}.</p>
<nav aria-label="Filing year">{nav}</nav>
<p>Open a quarter for cash flows. Select a filing date for the original SEC document.</p>
<p class="note">Quarterly totals run through {qs[-1]['period']}. Quarterly flows use the change in year-to-date totals. The first includes July 2020. Negative amounts are outflows.</p>
<p class="note">The filing list shows reported windows. Some overlap or span quarters, so use the quarterly totals for sums. Units are BTC or shares as reported, including pre-split shares. ATM means at-the-market stock sale. Dollar amounts are transaction sizes unless labeled otherwise. Cash flows alone cannot tie each purchase to a specific financing.</p>
<details class="fold"><summary>Quarterly coverage and limits</summary>
<p>Filed holdings control the totals. Gaps are already inside those totals. Unflagged rows can still lack exact transaction dates or funding links. The matrix describes the quarterly source alone.</p>
<div role="region" tabindex="0" aria-label="Quarter coverage" style="overflow:auto"><table><thead><tr><th>Period</th><th>Held BTC</th><th>BTC gap</th><th>Timing</th><th>Funding</th></tr></thead><tbody>{coverage}</tbody></table></div></details>
<details class="fold" id="gaps"><summary>{len([r for r in events if r['gap_period']])} gaps in the purchase record</summary>
<p>These differences between successive holdings and itemized purchases are covered by quarterly totals. They are not individual trades. Each link opens the quarterly report or the next disclosure.</p>
<ul>{gaps}</ul><p>Quarterly financing lines can include several transactions. The list below covers selected financing disclosures and does not itemize every cash flow. Weekly attribution starts in June 2026.</p></details>
<p class="note">Download CSVs · {files}</p>
{''.join(sections)}</main></body></html>'''


if __name__ == '__main__':
    Path('site/history.html').write_text(render(), encoding='utf-8')
