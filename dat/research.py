"""Frozen post-disclosure pilot and downloadable robustness checks. No live fetches."""
import csv
import json
from datetime import date, datetime, timedelta, timezone
from html import escape
from pathlib import Path
from dat.balances import BMNR_10K, BMNR_LATER, read
from dat.observation import session
from dat import engine


def order_effects(root):
    for firm in ('MSTR', 'SBET', 'BMNR'):
        bal, quotes, stated, actions = engine.load(root, firm)
        states = engine.states(firm, bal, quotes, stated, actions)
        weeks = sorted(states)
        for a, b in zip(weeks, weeks[1:]):
            prev, cur = states[a], states[b]
            rows = engine.week_rows(firm, a, b, prev, cur, actions)
            trades = [r for r in rows if r['action'] != 'carry' and not r.get('label')]
            if len(trades) < 2:
                continue
            scale = engine.state_net(cur)['S'] * cur['p']
            def effects(items):
                return [r['dn_exact'] * scale for r in engine.attribute(prev, cur, items)[0][2:-1]]
            forward, reverse = effects(trades), effects(trades[::-1])[::-1]
            if abs(sum(forward) - sum(reverse)) > .01:
                raise ValueError('Order changed combined effect')
            for r, x, y in zip(trades, forward, reverse):
                yield dict(firm=firm, period=b, action=r['action'], ticker=r['ticker'],
                           ledger_usd=round(x, 2), reversed_usd=round(y, 2), difference_usd=round(x-y, 2))



def pilot(root):
    """Six independent, synthetic BMNP issues. No shares inferred from later anchors."""
    def rows(name):
        return read(str(Path(root) / (name + '.csv')))

    accept = {r['accession']: r for r in rows('acceptance')}
    anchor = accept[BMNR_10K.split('/')[-2]]
    count = next(n for d, n, _, _ in BMNR_LATER if d == '2026-11-04')
    prices = {(r['date'], r['ticker']): float(r['close']) for r in rows('prices')}
    actions = [r for r in rows('actions') if r['firm'] == 'BMNR']
    for r in rows('stated'):
        end, filed = r['week_end'], r['filed']
        if r['firm'] != 'BMNR' or not '2026-11-15' <= end <= '2026-12-20':
            continue
        stamp = accept[r['filing_url'].split('/')[-2]]
        cutoff = datetime.fromisoformat(filed).replace(tzinfo=timezone.utc) + timedelta(days=1)
        if not (anchor['accepted_utc'] < stamp['accepted_utc'] and stamp['filed'] == filed
                and datetime.fromisoformat(stamp['accepted_utc']) < cutoff):
            raise ValueError('Check acceptance vintage')
        day = date.fromisoformat(filed) + timedelta(days=1)
        while session(day.isoformat()) != day.isoformat():
            day += timedelta(days=1)
        day = day.isoformat()
        known = [a for a in actions if a['filed'] <= filed and a['week_end'] <= end]
        shares = count - sum(float(a['units']) for a in known
                             if a['action'] == 'buyback_common' and a['week_end'] > '2026-11-08')
        claims = sum(float(a['units']) * (1 if a['action'] == 'issue_pref' else -1)
                     for a in known if a['ticker'] == 'BMNP' and a['action'] in ('issue_pref', 'retire_pref'))
        row = dict(balance=end, accepted_utc=stamp['accepted_utc'], signal_utc=cutoff.isoformat(),
                   session=day, basic_proxy=shares, claims_usd=claims, filing=r['filing_url'])
        eth = prices.get((filed, 'ETH'))
        signal = prices.get((filed, 'BMNR')), prices.get((filed, 'BMNP'))
        fill = prices.get((day, 'BMNR')), prices.get((day, 'BMNP'))
        if not all([eth, *signal, *fill]):
            yield dict(row, decision='missing input')
            continue
        assets = float(r['coins']) * eth + float(r['usd_reserve']) - claims
        gross = 100 * signal[0] * shares / assets
        # Fixed synthetic order, price impact on each leg, 365 days of simple carry.
        units, factor = 10000, .99 * .995 / 1.005
        bought = units * fill[1] * factor / fill[0]
        if bought >= shares or assets <= 109.5 * units:
            yield dict(row, decision='capacity exceeded')
            continue
        before = assets / shares / eth
        after = (assets - 109.5 * units) / (shares - bought) / eth
        on = signal[1] > gross
        yield dict(row, eth=eth, signal_common=signal[0], signal_pref=signal[1], gross_line=gross,
                   next_common=fill[0], next_pref=fill[1], net_line=109.5 * fill[0] * shares / assets / factor,
                   decision='hypothetical' if on else 'no signal', shares_bought=bought if on else 0,
                   hold_eth=before, scenario_eth=after if on else before, change_bp=(after / before - 1)*1e4 if on else 0)


def financing_study():
    """Use the dated release so a weekly refresh cannot change the historical sample."""
    summary = json.loads((Path(__file__).resolve().parents[1] / "site/financing-study.json").read_text())
    lines = []
    for ticker, company in (("MSTR", "Strategy"), ("BMNR", "BitMine")):
        row = summary[ticker]
        lines.append(f"{company} had {row['gross']} positive signals in {row['releases']} releases. "
                     f"{row['positive']['primary']} remained positive after costs.")
    return f"""<section id="financing"><h1>What survived the next close?</h1>
<p class="dek">{' '.join(lines)}</p>
<p>Retrospective study of synthetic orders, June 29 to December 27, 2026. A positive signal means the modeled trade increased net coins per diluted share before costs. The comparison holds the balance and coin price fixed and uses the next trading session’s common and preferred closes.</p>
<p>Strategy would issue common shares to retire STRC. BitMine would issue BMNP to repurchase common shares. Each scenario uses 10,000 preferred shares, a $100 assumed claim, a 1% issuance fee, a 0.5% adverse price move on each leg and one year of dividends at an assumed 12% for STRC or 9.5% for BMNP.</p>
<p><strong>Execution remains unverified for every signal.</strong> Some share counts use later disclosures. Closing prices cannot establish available liquidity, cash or legal authority. These calculations measure backing per share. They do not measure investment returns.</p>
<p><a href="financing-study.json">Scenario totals</a> · <a href="financing-filings.csv">Filing index and acceptance times</a> · <a href="https://github.com/RahilBhavan/dat-accretion/blob/main/docs/financing-study.md">Method and reproduction</a></p>
<h2>Institutional evaluations</h2><p>Compare a filing with your own treasury model using the <a href="https://dat.rahilbhavan.com/demo.html">synthetic demo</a>. To discuss a pilot, <a href="mailto:rahil@bhavanzim.com?subject=DAT%20Research%20pilot">contact Rahil</a> with the issuer and the decision you want to test. Please leave out confidential data.</p></section>"""


def export(root, folder, d):
    out = Path(folder)
    cases = list(pilot(root))
    orders = sorted(order_effects(root), key=lambda r: -abs(r['difference_usd']))
    peak = orders[0]
    obs = []
    for w in d['weeks']:
        if not w.get('value'):
            continue
        obs.append({k: w.get(k) for k in ('firm','week_end','filed','price_date','preferred_source','m','q','refit_m','filed_effect')}
                   | dict(residual=w['value']['residual'], control=w['control'], source=w['filing_urls'][0]))
    obs.sort(key=lambda x: -abs(x['residual']))
    for name, rows in [('pilot', cases), ('orders', orders), ('diagnostics', obs)]:
        with (out / (name + '.csv')).open('w', newline='') as f:
            writer = csv.DictWriter(f, fieldnames=list(dict.fromkeys(k for row in rows for k in row)), lineterminator='\n')
            writer.writeheader()
            writer.writerows(rows)

    def table(headers, rows):
        th = ''.join(f'<th scope="col">{s}</th>' for s in headers)
        body = ''.join('<tr>' + ''.join(f'<td>{escape(str(s))}</td>' for s in row) + '</tr>' for row in rows)
        return f'<div role="region" aria-label="{headers[0]} details" tabindex="0" style="overflow:auto"><table><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table></div>'

    trades = [x for x in cases if x['decision'] == 'hypothetical']
    results = table(['Balance','Change (bp)','Next session','Decision'],
                    [(r['balance'],format(r['change_bp'],'+.3f') if 'change_bp' in r else '—',r['session'],r['decision']) for r in cases])
    audit = table(['Firm','Period','Filed ($)','Unexplained ($)','Residual test'],
                  [(r['firm'],r['week_end'],format(r['filed_effect'],',.0f'),format(r['residual'],',.0f'),r['control']) for r in obs[:10]])
    (out/'research.html').write_text(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>After the filing | DAT Accretion</title><meta name="description" content="Strategy and BitMine financing scenarios, timing and weekly attribution checks.">
<link rel="icon" href="icon.svg"><link rel="stylesheet" href="style.css"></head><body class="evidence"><main><p><a href="index.html">DAT Accretion</a> / <a href="playbook.html">Playbook</a></p>
{financing_study()}
<section><h2>Earlier BitMine pilot using basic shares</h2>
<p class="dek">{sum(x['change_bp'] > 0 for x in trades)} of {len(trades)} gross BitMine signals still add ETH per basic share after next-session pricing, execution costs and one year of carry.</p>
<p>Largest absolute change in this sample was {max((abs(r['change_bp']) for r in trades), default=0):.3f} basis points. Exploratory model for six releases after the <a href="{BMNR_10K}">November 10 annual report</a>. Each trade stands alone. No actual orders or investor returns.</p>
{results}
<p><a href="pilot.csv">All attempts and the no-trade baseline</a> · <a href="data/acceptance.csv">SEC acceptance times</a> · <a href="https://data.sec.gov/submissions/CIK0001829311.json">SEC index</a></p>
<h2>What the model knew</h2>
<p>Start with 626,451,021 basic shares on November 4. Subtract subsequent disclosed buybacks. Unreported issuance and awards could change the result. Use reported ETH and liquid assets, zero debt and the outstanding BMNP face amount. This proxy differs from the fully diluted dashboard.</p>
<p>At midnight UTC after filing, compare BMNP with $100 times the common multiple using that day’s exchange closes and completed UTC ETH day. If higher, model a sale of 10,000 BMNP and a common buyback at the next session’s closes. Freeze ETH and the balance. Deduct 1% issuance fees, 0.5% slippage per leg and $9.50 per preferred share. The baseline holds still.</p>
<p>Assume paired depth for the order. Actual capacity, issuance restrictions and quote revisions are unknown. The archive has daily labels, without trade timestamps. Missing inputs skip the event.</p></section>
<section><h2>Largest unexplained changes</h2><p>Dollar equivalents at the closing coin price. The filed effect excludes estimated issuance and carry. Reversing trade order moves the {peak['period']} {peak['ticker']} contribution by ${abs(peak['difference_usd']):,.0f} without changing the combined effect. <a href="orders.csv">Both orderings</a>. Price and dilution revaluation sit outside both columns. Only qualifying Strategy weeks have a residual test.</p>
{audit}<p><a href="diagnostics.csv">All non-anchor observations</a> · <a href="data/weekly.csv">Weekly inputs</a> · <a href="data/prices.csv">Daily prices</a></p>
<h2>Reading the downloads</h2><p>week_end dates the balance, filed dates the disclosure and price_date dates the market inputs. p and s are dollars per coin and common share. n is net coins per diluted share. m is common price divided by net asset value per share. q is preferred dollars per $100 of face value divided by 100. The June 14 BMNP row uses the $80 offering price. refit_m reclassifies estimated rewards and refits issuance to filed totals. One basis point is 0.01%.</p>
<p>Weekly checks exclude independent ETH quote comparisons. BitMine includes marketable securities. SharpLink reports cash intermittently. See <a href="index.html#method">methods and exclusions</a>.</p></section></main></body></html>""")
