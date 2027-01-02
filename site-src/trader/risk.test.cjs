// Offline regression checks using the saved exchange and coin histories.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const risk = require('../../site/trader-risk.js');
const tape = require('../../site/trader-tape.js');
const data = Object.fromEntries(['playbook.json', 'trader-prices.json', 'weekly-seven.json']
  .map((file) => [file, require('../../site/' + file)]));
const issuers = tape.universe(data);
const { pairs } = issuers.find((ctx) => ctx.ticker === 'MSTR');
const defaults = { side: 'long', mode: 'beta', shares: '100', budget: '500', bps: '0' };
const position = (patch, rows = pairs) => risk.readPosition(rows, { ...defaults, ...patch });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);

// Independent check of the slope, using sums of products rather than centered data.
function slope(rows) {
  const n = rows.length - 1;
  let x = 0, y = 0, xx = 0, xy = 0;
  for (let i = 1; i <= n; i++) {
    const a = rows[i][1] / rows[i - 1][1] - 1;
    const b = rows[i][2] / rows[i - 1][2] - 1;
    x += a;
    y += b;
    xx += a * a;
    xy += a * b;
  }
  return (n * xy - x * y) / (n * xx - x * x);
}

test('current exposure uses the latest marks, historical ratios stop before the opening stock close', () => {
  assert.equal(issuers.length, 10);
  let replayed = 0;
  for (const { pairs } of issuers) {
    const p = position({}, pairs);
    if (!risk.replay(pairs, p)) {  // too sparse: some 64-close window spans over 200 sessions
      assert.ok(pairs.slice(-128, -1).some((r, i, w) => w[i + 63] && w[i + 63][5] - r[5] > 200));
      continue;
    }
    replayed++;
    near(p.ratio, slope(pairs.slice(-64)));
    const { rows, net, stock } = risk.replay(pairs, p);
    assert.equal(rows.length, 63);
    const candles = pairs.slice(-128);
    rows.forEach((row, i) => {
      const fit = slope(candles.slice(i, i + 64));
      near(row.hedge, fit);
      assert.equal(row.fitEnd, candles[i + 63][0]);
      assert.equal(row.start, candles[i + 64][0]);
      assert.equal(row.end, candles[i + 65][0]);
      const a = candles[i + 64], b = candles[i + 65];
      const move = (b[2] - a[2]) / a[2] - fit * (b[1] - a[1]) / a[1];
      near(row.net, pairs.at(-1)[2] * move);
    });
    for (const [key, stats] of [['net', net], ['stock', stock]]) {
      near(stats.pnl, Math.min(...rows.map((r) => r[key])) * 100);
      assert.equal(stats.breaches, rows.filter((r) => r[key] * 100 < -500).length);
      assert.ok(rows.every((r) => r[key] * stats.size >= -500));
      assert.ok(rows.some((r) => r[key] * (stats.size + 1) < -500));
    }
  }
  assert.ok(replayed >= 7);
});

test('the two most recent coin prices cannot leak into the final historical beta', () => {
  const baseline = risk.replay(pairs, position({}));
  // Synthetic perturbation for a look-ahead test only.
  const altered = structuredClone(pairs);
  altered.at(-1)[1] *= 2;
  altered.at(-2)[1] *= 1.1;
  const changed = risk.replay(altered, position({}, altered));
  assert.notEqual(changed.rows.at(-1).coinReturn, baseline.rows.at(-1).coinReturn);
  assert.deepEqual(changed.rows.map((r) => r.hedge), baseline.rows.map((r) => r.hedge));
});

test('short and long legs reverse, round-trip costs remain a debit, no hedge removes costs', () => {
  for (const mode of ['one', 'custom', 'beta', 'none']) {
    const args = { mode, bps: '20', custom: '0.35' };
    const long = position(args), short = position({ ...args, side: 'short' });
    assert.equal(short.shares, -100);
    const a = risk.replay(pairs, long), b = risk.replay(pairs, short);
    a.rows.forEach((r, i) => {
      if (mode !== 'beta') assert.equal(r.hedge, { one: 1, custom: .35, none: 0 }[mode]);
      near(r.cost, pairs.at(-1)[2] * Math.abs(r.hedge) * .002);
      near(r.coin, -r.coinReturn * r.hedge * pairs.at(-1)[2]);
      near(r.net + b.rows[i].net, -2 * r.cost);
      if (mode === 'none') near(r.net, r.stock);
    });
  }
});

test('invalid inputs, missing history and flat fits cannot silently show a stale hedge', () => {
  for (const patch of [{ shares: 0 }, { shares: '1.1' }, { budget: '' }, { budget: 12.333 },
    { bps: '' }, { bps: -5 }, { mode: 'custom', custom: '' }, { mode: 'custom', custom: 101 },
    { mode: 'other' }, { side: 'other' }]) assert.ok(position(patch).error);
  for (const rows of [[], pairs.slice(-63), pairs.slice().reverse(), [...pairs, pairs.at(-1)],
    pairs.map(([d, , s]) => [d, pairs[0][1], s])]) assert.ok(position({}, rows).error);
  assert.equal(risk.replay(pairs.slice(-127), position({})), null);
  assert.equal(risk.replay(pairs.slice(-128), position({})).rows.length, 63);
  assert.equal(risk.replay(pairs.slice(-64), position({ mode: 'one' })).rows.length, 63);
  assert.equal(risk.replay(pairs, position({ budget: '.01' })).net.size, 0);
});

test('CSV carries signed notional, fitted cutoff, scaled costs and reproducible net P&L', () => {
  const p = position({ side: 'short', shares: 23, bps: 9 });
  const replay = risk.replay(pairs, p);
  const lines = risk.csv({ ticker: 'MSTR', coin: 'BTC', pairs }, p, replay).trim().split('\r\n');
  assert.equal(lines.length, 64);
  const headers = lines.shift().split(',');
  lines.forEach((line, i) => {
    const values = line.split(',');
    assert.equal(values.length, headers.length);
    const row = Object.fromEntries(headers.map((h, j) => [h, values[j]]));
    assert.equal(+row.signed_shares, -23);
    assert.ok(row.fit_through < row.start);
    near(+row.hypothetical_net_usd, +row.stock_pnl_usd + +row.coin_pnl_usd - row.cost_usd);
    near(+row.hypothetical_net_usd, replay.rows[i].net * 23);
  });
});

test('Midnight comparison holds hedge, costs and equity exposure fixed', () => {
  const p = position({bps: 10})
  const replay = risk.replay(pairs, p)
  const later = pairs.slice(-64)
  const expected = replay.rows.map((row,i) => {
    const move = later[i+1][3]/later[i][3]-1
    return row.stock - move * row.hedge * pairs.at(-1)[2] - row.cost
  })
  near(Math.min(...expected)*100, replay.midnight.pnl)
})
