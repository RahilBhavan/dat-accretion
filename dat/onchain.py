"""BTC, ETH and SOL in dollars, calculated from Uniswap v3 pools on Ethereum. stdlib only. No price vendor is involved.

Each price is a pool's own ten-minute time-weighted average, ending at the last block at or before the requested time.
An average is used because one trade can move a single block's price. Any archive node returns the same numbers.

These are proxies, not exchange prices: BTC is WBTC, SOL is Wormhole SOL, and the dollar is USDC. The price is wrong if one
of those loses its peg.
"""
from decimal import Decimal, localcontext
import json
import time
from urllib.request import Request, urlopen

SOURCE = 'Uniswap v3 pools on Ethereum, 10-minute average. BTC is WBTC, SOL is Wormhole SOL, USD is USDC'
NODE = 'https://eth.drpc.org'
BATCH = 3  # the node's free limit
WINDOW = 600
WETH, USDC = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
WBTC, WSOL = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599', '0xd31a59c85ae9d8edefec411d448f90841571b89c'
DECIMALS = {WETH: 18, USDC: 6, WBTC: 8, WSOL: 9}
# Address, token0, token1. confirm() checks the tokens on chain. BTC goes through ETH: that pool's 0.05% fee keeps its price
# closer to the market than the 0.3% WBTC/USDC pool (median gap 0.055% against 0.149% on 20 sampled days).
POOLS = {
    'BTC': ('0x4585fe77225b41b697c938b018e2ac67ac5a20c0', WBTC, WETH),
    'ETH': ('0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640', USDC, WETH),
    'SOL': ('0x127452f3f9cdc0389b0bf59ce6131aa3bd763598', WETH, WSOL),
}
LINKS = [f'https://etherscan.io/address/{pool}' for pool, _, _ in POOLS.values()]


def post(calls):
    body = json.dumps([dict(jsonrpc='2.0', id=i, method=m, params=p) for i, (m, p) in enumerate(calls)]).encode()
    request = Request(NODE, body, {'Content-Type': 'application/json', 'User-Agent': 'price-research'})
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def rpc(calls, send=post, pause=time.sleep):
    """Every answer, in order. A missing or failed answer is retried, then raises."""
    out = []
    for i in range(0, len(calls), BATCH):
        part = calls[i:i + BATCH]
        for attempt in range(6):
            try:
                answers = send(part)
                found = {x['id']: x['result'] for x in answers}
                if len(answers) != len(part) or len(found) != len(part):
                    raise ValueError('repeated or missing answers')
                out += [found[k] for k in range(len(part))]
                break
            except (OSError, ValueError, KeyError, TypeError) as error:
                problem = error
            pause(2 ** attempt)  # the free node limits the rate
        else:
            raise OSError(f'Ethereum node did not answer: {problem!r}')
    return out


def stamp(number, rpc):
    [block] = rpc([('eth_getBlockByNumber', [hex(number), False])])
    if int(block['number'], 16) != number:
        raise ValueError(f'Asked for block {number}, got {block["number"]}')
    return int(block['timestamp'], 16)


def block_before(target, known, rpc):
    """(number, time) of the last block at or before target, given any later block.

    Blocks are at least 12 seconds apart. That bounds the answer from both sides, however many slots were missed."""
    high, above = known
    if above <= target:
        return known
    low = max(0, high - -(-(above - target) // 12))
    below = stamp(low, rpc)
    if below > target:
        raise ValueError(f'{target} is before the first block')
    halve = False
    while True:
        guess = low + (target - below) // 12  # no later block can qualify
        if guess == low or high - low == 1:
            return low, below
        guess = (low + high) // 2 if halve else min(guess, high - 1)
        halve = not halve  # missed slots can stall the estimate, so every second step halves the range
        at = stamp(guess, rpc)
        if at <= target:
            low, below = guess, at
        else:
            high = guess


def average(answer, token0, token1):
    """token0 priced in token1, from the average tick of an observe([WINDOW, 0]) answer."""
    words = [int(answer[2 + 64 * i:66 + 64 * i], 16) for i in range(5)]
    first, last = (w - (1 << 256) if w >> 255 else w for w in words[3:5])
    with localcontext(prec=50):
        return Decimal('1.0001') ** (Decimal(last - first) / WINDOW) * Decimal(10) ** (DECIMALS[token0] - DECIMALS[token1])


def dollars(answers):
    raw = {coin: average(answer, *POOLS[coin][1:]) for coin, answer in zip(POOLS, answers, strict=True)}
    eth = 1 / raw['ETH']
    return {'BTC': float(round(raw['BTC'] * eth, 2)), 'ETH': float(round(eth, 2)), 'SOL': float(round(eth / raw['SOL'], 4))}


def confirm(rpc):
    selectors = ('0x0dfe1681', '0xd21220a7')  # token0(), token1()
    got = rpc([('eth_call', [{'to': pool, 'data': s}, 'latest']) for pool, _, _ in POOLS.values() for s in selectors])
    if ['0x' + x[-40:] for x in got] != [t for _, a, b in POOLS.values() for t in (a, b)]:
        raise ValueError('A pool no longer holds the expected tokens')


def marks(times, rpc=rpc):
    """{unix time: {'BTC': usd, 'ETH': usd, 'SOL': usd}}"""
    if not times:
        return {}
    confirm(rpc)
    # Finalized blocks cannot be reorganised, so a saved price never needs to change. Finality takes about 15 minutes.
    [final] = rpc([('eth_getBlockByNumber', ['finalized', False])])
    known = int(final['number'], 16), int(final['timestamp'], 16)
    if max(times) > known[1]:
        raise ValueError('The requested time is not finalized on chain yet')
    data = '0x883bdbfd' + ''.join(f'{x:064x}' for x in (32, 2, WINDOW, 0))  # observe([WINDOW, 0])
    out = {}
    for at in sorted(times, reverse=True):  # newest first, so the last block found is always the later bound
        known = block_before(at, known, rpc)
        out[at] = dollars(rpc([('eth_call', [{'to': pool, 'data': data}, hex(known[0])]) for pool, _, _ in POOLS.values()]))
    return out
