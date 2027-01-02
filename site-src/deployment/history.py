"""Month-end BTC from Ethereum pools -> data/btc_month_end.csv, and its monthly returns -> site/deployment-history.js. stdlib only.

Each price is an average over about ten minutes, ending at the last block by 00:00 UTC after the month's last day, read from the chain. Uniswap v2 pools cover May
2020 to November 2021. From December 2021 the deeper v3 pools of dat/onchain.py take over. Over the 61 months that have both, the
median gap is 0.14% and the largest 0.49%. BTC is WBTC and the dollar is USDC.

    python site-src/deployment/history.py            # rebuild the returns from the saved prices, offline
    python site-src/deployment/history.py --extend   # first read any finished month not yet saved
"""
import csv
import datetime as dt
import json
from decimal import Decimal, localcontext
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from dat.onchain import DECIMALS, POOLS, USDC, WBTC, WETH, WINDOW, average, confirm, rpc, stamp  # noqa: E402

SAVED, PAGE = ROOT / 'data/btc_month_end.csv', ROOT / 'site/deployment-history.js'
V2 = {'ETH': ('0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc', USDC, WETH), 'BTC': ('0xbb2b8038a1640196fbe3e38816f3e67cba72d940', WBTC, WETH)}
V3_FROM = '2021-12-31'


def last_block(target, known, stamp=stamp, rpc=rpc):
    """(number, time) of the last block at or before target. Before the 2022 merge block spacing was random, so assume nothing."""
    high, above = known
    if above <= target:
        return known
    step, low = max(64, (above - target) // 13), None
    while low is None:
        number = max(0, high - step)
        at = stamp(number, rpc)
        if at <= target:
            low, below = number, at
        elif number == 0:
            raise ValueError(f'{target} is before the first block')
        else:
            high, above, step = number, at, max(64, (at - target) // 13)
    turn = 0
    while high - low > 1:
        guess = low + (high - low) * (target - below) // (above - below) if turn % 3 else (low + high) // 2
        guess, turn = min(high - 1, max(low + 1, guess)), turn + 1
        at = stamp(guess, rpc)
        if at <= target:
            low, below = guess, at
        else:
            high, above = guess, at
    return low, below


def v2(at, known):
    """token0 in token1 from the pair's own price accumulator, between two blocks ten minutes apart."""
    late = last_block(at, known)
    early = last_block(at - WINDOW, late)
    found = {}
    for coin, (pair, token0, token1) in V2.items():
        totals = []
        for block, time in (early, late):
            reserves, total = rpc([('eth_call', [{'to': pair, 'data': d}, hex(block)]) for d in ('0x0902f1ac', '0x5909c0d5')])
            r0, r1, last = (int(reserves[2 + 64 * i:66 + 64 * i], 16) for i in range(3))
            totals.append(int(total, 16) + (r1 << 112) // r0 * ((time - last) % 2**32))  # carried to the block's own time
        with localcontext(prec=60):
            found[coin] = Decimal((totals[1] - totals[0]) % 2**256) / (late[1] - early[1]) / 2**112 * Decimal(10) ** (DECIMALS[token0] - DECIMALS[token1])
    return found['BTC'] / found['ETH']


def v3(at, known):
    block, _ = last_block(at, known)
    data = '0x883bdbfd' + ''.join(f'{x:064x}' for x in (32, 2, WINDOW, 0))
    btc, eth = rpc([('eth_call', [{'to': POOLS[c][0], 'data': data}, hex(block)]) for c in ('BTC', 'ETH')])
    return average(btc, *POOLS['BTC'][1:]) / average(eth, *POOLS['ETH'][1:])


def month_ends(first, limit):
    day = dt.date.fromisoformat(first)
    while True:
        after = (day.replace(day=1) + dt.timedelta(days=32)).replace(day=1)  # the first of the next month
        at = int(dt.datetime.combine(after, dt.time(), dt.UTC).timestamp())
        if at > limit:
            return
        yield (after - dt.timedelta(days=1)).isoformat(), at
        day = after


def read():
    with SAVED.open() as f:
        return list(csv.DictReader(f))


def extend():
    confirm(rpc)
    [final] = rpc([('eth_getBlockByNumber', ['finalized', False])])
    known, rows = (int(final['number'], 16), int(final['timestamp'], 16)), read()
    have = {r['month_end'] for r in rows}
    for day, at in month_ends('2020-05-01', known[1]):
        if day not in have:
            deep = day >= V3_FROM
            rows.append(dict(month_end=day, usd=round(float((v3 if deep else v2)(at, known)), 2), pools='v3' if deep else 'v2'))
            print(rows[-1])
    rows.sort(key=lambda r: r['month_end'])
    with SAVED.open('w', newline='') as f:
        w = csv.DictWriter(f, ('month_end', 'usd', 'pools'), lineterminator='\n')
        w.writeheader()
        w.writerows(rows)


def returns(rows):
    for a, b in zip(rows, rows[1:]):
        gap = dt.date.fromisoformat(b['month_end']) - dt.date.fromisoformat(a['month_end'])
        if not 28 <= gap.days <= 31:
            raise ValueError(f"Missing month after {a['month_end']}")
    return [round(float(b['usd']) / float(a['usd']) - 1, 9) for a, b in zip(rows, rows[1:])]


def main():
    if '--extend' in sys.argv:
        extend()
    rows = read()
    PAGE.write_text('// Month-end BTC returns from Ethereum pools, first one June 2020. See site-src/deployment/README.md.\n'
                    'const btcReturns = ' + json.dumps(returns(rows)) + '\n'
                    'if (typeof module !== "undefined") module.exports = btcReturns\n')
    print(f"{PAGE.relative_to(ROOT)}: {len(rows) - 1} returns to {rows[-1]['month_end']}")


if __name__ == '__main__':
    main()
