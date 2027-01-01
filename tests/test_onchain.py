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


def chain(stamps, asked=None):
    """Synthetic chain: block n has time stamps[n]."""
    def rpc(calls):
        if asked is not None:
            asked.extend(calls)
        return [{'number': p[0], 'timestamp': hex(stamps[int(p[0], 16)])} for _, p in calls]
    return rpc


def test_block_search_is_exact_and_short_with_missed_slots():
    stamps, t = [], 1_000_000
    for n in range(4_000):
        t += 12 * (1 if n % 97 else 4) + (12 * 60 if n == 2_000 else 0)  # single gaps and one 12-minute outage
        stamps.append(t)
    targets = [stamps[1_000], stamps[1_200] + 5, stamps[1_200] - 1, stamps[2_000] - 1, stamps[1_999] + 300, stamps[3_500] + 11]
    for known in (3_600, 3_999):
        for target in targets:
            asked = []
            n, at = onchain.block_before(target, (known, stamps[known]), chain(stamps, asked))
            assert at == stamps[n] <= target < stamps[n + 1]
            assert len(asked) <= 25


def test_known_block_at_the_target_needs_no_search():
    assert onchain.block_before(500, (7, 500), None) == (7, 500)


def test_search_stops_at_the_first_block():
    rpc = chain([100, 124])
    assert onchain.block_before(100, (1, 124), rpc) == (0, 100)
    with pytest.raises(ValueError, match='before the first block'):
        onchain.block_before(99, (1, 124), rpc)


def test_stale_block_answer_is_refused():
    with pytest.raises(ValueError, match='Asked for block 101'):
        onchain.stamp(101, lambda calls: [{'number': hex(100), 'timestamp': hex(1200)}])


def test_repeated_answer_ids_are_retried_then_refused():
    with pytest.raises(OSError, match='repeated'):
        onchain.rpc([('eth_call', [])], lambda part: [{'id': 0, 'result': '0x1'}] * 2, pause=lambda s: None)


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
    with pytest.raises(ValueError, match='not finalized'):
        onchain.marks([101], rpc)


def test_sol_issuer_balances_use_pool_prices():
    import json
    from pathlib import Path
    text = Path('site/weekly-seven.json').read_text()
    assert 'coinbase' not in text.lower()
    firms = json.loads(text)['firms']
    prices = {(b['end'], b['price']) for k in ('FWDI', 'HSDT', 'DFDV', 'UPXI') for b in firms[k]['balances']
              if b['end'] in ('2026-06-30', '2026-09-30')}
    assert prices == {('2026-06-30', 73.38), ('2026-09-30', 118.09)}
