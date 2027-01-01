"""Price arithmetic and block search on synthetic chains, plus one recorded pool answer."""
import math

import pytest

from dat import onchain

WORD = 1 << 256


def answer(first, last):
    words = (64, 160, first % WORD, last % WORD)  # only words 3 and 4 after the length are read
    return '0x' + ''.join(f'{x:064x}' for x in (words[0], words[1], 2, *words[2:]))


def ticks(price, token0, token1):
    raw = price / 10 ** (onchain.DECIMALS[token0] - onchain.DECIMALS[token1])
    return round(math.log(raw, 1.0001)) * onchain.WINDOW


def test_pools_give_dollars_with_either_token_order():
    wanted = {'BTC': 50_000, 'ETH': 1_600, 'SOL': 60}
    direct = {'BTC': 50_000 / 1_600, 'ETH': 1 / 1_600, 'SOL': 1_600 / 60}  # token0 priced in token1
    answers = [answer(-7, -7 + ticks(direct[c], *onchain.POOLS[c][1:])) for c in onchain.POOLS]
    for coin, usd in onchain.dollars(answers).items():
        assert usd == pytest.approx(wanted[coin], rel=2e-4)


def chain(stamps):
    """Synthetic chain: block n has time stamps[n]."""
    def rpc(calls):
        return [{'number': p[0], 'timestamp': hex(stamps[int(p[0], 16)])} for _, p in calls]
    return rpc


def test_block_search_skips_empty_slots_in_both_directions():
    stamps, t = [], 1_000_000
    for n in range(4_000):
        t += 12 if n % 97 else 48  # some slots are empty
        stamps.append(t)
    rpc = chain(stamps)
    for known in (900, 1_500, 2_600):  # well inside the chain: a guess can overshoot
        for target in (stamps[1_000], stamps[1_200] + 5, stamps[1_200] - 1, stamps[2_500]):
            n, at = onchain.block_before(target, (known, stamps[known]), rpc)
            assert at == stamps[n] <= target < stamps[n + 1]


def test_failed_node_raises_after_retries():
    calls = []

    def send(part):
        calls.append(1)
        return [{'id': 0, 'error': {'message': 'limit'}}]
    with pytest.raises(OSError, match='did not answer'):
        onchain.rpc([('eth_call', [])], send, pause=lambda s: None)
    assert len(calls) == 6


def test_unexpected_pool_tokens_stop_the_run():
    with pytest.raises(ValueError, match='expected tokens'):
        onchain.confirm(lambda calls: ['0x' + '0' * 64] * len(calls))


def test_future_time_is_refused():
    def rpc(calls):
        if calls[0][0] == 'eth_call':
            return ['0x' + t[2:].rjust(64, '0') for _, a, b in onchain.POOLS.values() for t in (a, b)]
        return [{'number': '0x10', 'timestamp': '0x64'}]
    with pytest.raises(ValueError, match='not reached'):
        onchain.marks([101], rpc)
