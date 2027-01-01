"""Dated filing reconciliations. Leave the archived ledger and its attribution order intact."""
from dat import engine
from dat.balances import Q3_10Q, SBET_10Q
from dat.strategy_register import SIGN

MILLION = 1_000_000


def strategy(states, actions):
    # 10-Q, Item 3, USD Assets. history_quarters.cash_usd is consolidated cash, a different measure.
    quarter = 5_800_000_000
    sep, oct4 = '2026-09-30', '2026-10-04'
    rolled = states[sep]['R']
    october = [a for a in actions if a['week_end'] == oct4]
    flow = sum(SIGN[a['action']] * float(a['usd']) for a in october)
    [interest] = [a for a in october if a['ticker'] == 'INT_INC']
    [retirement] = [a for a in actions if a['week_end'] == sep and a['ticker'] == 'STRC']
    # The split is specific to footnote (1) of the October 5 repurchase table.
    if (interest['filing_url'] != retirement['filing_url'] or
            '/000119312526413164/' not in retirement['filing_url'] or
            float(retirement['usd']) != 102_600_000 or float(interest['usd']) != 22_200_000):
        raise ValueError('Review September STRC funding against the October 5 repurchase table')
    gap = rolled - quarter
    october_gap = states[oct4]['R'] - rolled - flow
    return {
        sep: dict(group='estimate', url=Q3_10Q,
                  text=f'Strategy’s October 5, 2026 8-K implies a September 30 roll of ${rolled / MILLION:,.1f} million. '
                       f'The November 2 10-Q reports USD Assets of $5.80 billion, about ${gap / MILLION:,.1f} million below '
                       'the roll. The weekly series retains the roll.'),
        oct4: dict(group='convention', url=interest['filing_url'],
                   text='Strategy’s October 5 repurchase table, footnote (1), assigns $80.4 million of USD Cash and '
                        '$22.2 million of interest to September 28–30 STRC purchases. The ledger groups that interest '
                        'with October 4 carry. Its recognition date and the split of reserve use remain unknown.',
                   funding_window=['2026-09-28', sep], recognition_date=None,
                   rolled_open_usd=rolled, quarterly_open_usd=quarter, net_flow_usd=flow,
                   closing_usd=states[oct4]['R'], rolled_gap_usd=october_gap, quarterly_gap_usd=october_gap + gap),
    }


def bitmine(actions):
    day = '2026-06-14'
    [issue] = [a for a in actions if a['week_end'] == day and a['ticker'] == 'BMNP' and a['action'] == 'issue_pref']
    face, net = float(issue['units']), float(issue['usd'])
    q = float(issue['avg_price']) / 100
    gross = face * q
    # Multiply the engine's per-share effect by its price and share denominator to get dollars.
    first_order = net * (1 - 1 / q)
    gap = first_order - (net - face)
    return {day: dict(group='convention', url=issue['filing_url'],
                      text=f'BitMine’s June 2026 BMNP offering raised ${gross / MILLION:g} million gross and about '
                           f'${net / MILLION:g} million net. Discounts, commissions and estimated expenses total about '
                           f'${(gross-net) / MILLION:g} million. Using net proceeds at q = {q:.2f} scales that amount '
                           f'to a ${gap / MILLION:g} million difference between first-order and exact effects '
                           'at the pre-issue share count.')}


def sharplink(states, actions):
    day = '2026-06-28'
    prev, cur = states['2026-06-16'], states[day]
    rows = engine.week_rows('SBET', '2026-06-16', day, prev, cur, actions)
    # Issuance closed June 23. Both purchases span June 24–26. Keep their relative ledger order.
    for action in rows:
        expected = {'issue_common': '000149315226029804', 'buy_coin': '000149315226031202',
                    'buyback_common': '000149315226031202'}.get(action['action'])
        if expected and f'/{expected}/' not in action['filing_url']:
            raise ValueError('Review June SharpLink activity dates against the new filing')
    chronological = sorted(rows, key=lambda r: r['action'] != 'issue_common')

    def issuance(ordered):
        steps, _ = engine.attribute(prev, cur, ordered)
        [effect] = [r['dn_exact'] for r in steps if r['action'] == 'issue_common']
        return effect

    shift = (issuance(chronological) - issuance(rows)) * engine.state_net(cur)['S'] * cur['p']
    return {day: dict(group='convention', url=SBET_10Q,
                      text='SharpLink closed its share issue June 23, 2026, before the June 24–26 buyback and ETH '
                           'purchase. The June 28 bars follow ledger order. Their split depends on that order. '
                           'The closing balances and total effect stay the same. The Q2 10-Q supplies both dollar '
                           'amounts for the share transactions.',
                      issuance_first_change_usd=round(shift, 2),
                      issuance_date='2026-06-23', purchase_window=['2026-06-24', '2026-06-26'])}
