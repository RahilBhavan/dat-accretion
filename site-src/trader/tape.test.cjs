'use strict';
// Use the checked-in observations, plus deliberately damaged copies for failure paths.
const assert = require('node:assert/strict');
const T = require('../../site/trader-tape.js');
const data = Object.fromEntries(['playbook.json', 'trader-prices.json', 'weekly-seven.json'].map(
  name => [name, require('../../site/' + name)]));
const issuers = T.universe(data);
assert.equal(issuers.length, 10);
assert.equal(new Set(issuers.map(i => i.ticker)).size, issuers.length);
function close(a, b) {
  assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-10, a + ' versus ' + b);
}

// Independent raw-sums regression on the 63 changes before the opening close. Positions, not dates: gaps are left out.
function check(pairs, end, n) {
  const start = pairs.findIndex(r => r[5] === pairs[end][5] - n);
  if (start <= 63 || pairs[start - 1][5] - pairs[start - 64][5] > 200) return null;
  let x = 0, y = 0, xx = 0, xy = 0, yy = 0;
  for (let i = start - 63; i < start; i++) {
    const a = pairs[i][1] / pairs[i - 1][1] - 1;
    const b = pairs[i][2] / pairs[i - 1][2] - 1;
    x += a; y += b; xx += a * a; xy += a * b; yy += b * b;
  }
  const beta = (xy * 63 - x * y) / (xx * 63 - x * x);
  const r2 = beta * (xy * 63 - x * y) / (yy * 63 - y * y);
  const move = c => pairs[end][c] / pairs[start][c] - 1;
  return {start, beta, r2, residual: move(2) - beta * move(1)};
}
const days = data['trader-prices.json'].days;
let verified = 0, missing = 0;
for (const n of [1,5,21]) {
  const dates = T.sharedDates(issuers, n);
  assert.ok(dates.length);
  for (const date of [null, ...dates]) {
    const scan = T.scan(issuers, n, date);
    if (date) assert.ok(scan.filter(r => r.stockReturn != null).length >= 5);
    for (const [i, row] of scan.entries()) {
      const p = issuers[i].pairs;
      const end = date ? p.findIndex(r => r[0] === date) : p.length - 1;
      const expected = end < 0 ? null : check(p, end, n);
      if (!expected) {
        missing++;
        assert.ok(row.reason && row.residual === null && row.beta === null);
        if (/^No free price (1|5|21)/.test(row.reason)) assert.ok(!p.some(r => r[5] === p[end][5] - n));
        continue;
      }
      verified++;
      const start = expected.start;
      assert.equal(row.date, p[end][0]);
      assert.equal(row.start, p[start][0]);
      assert.equal(days.indexOf(row.date) - days.indexOf(row.start), n);  // exactly n sessions, whatever is missing between
      assert.equal(row.fitEnd, p[start - 1][0]);
      close(row.midnightGap, row.stockReturn - expected.beta * (p[end][3]/p[start][3]-1));
      assert.equal(row.closeUTC,p[end][4]);
      close(row.beta, expected.beta);
      close(row.residual, expected.residual);
      close(row.r2, expected.r2);
      const prior = [];
      for (let j = 64; j <= start; j++) { const x = check(p,j,n); if (x) prior.push(x.residual); }
      assert.equal(row.prior, prior.length);
      assert.equal(row.asLarge, prior.filter(d => Math.abs(d) >= Math.abs(expected.residual)).length);
    }
  }
}
assert.ok(verified > 100 && missing > 0);

// fits() is fit() at every position, to the last bit: on every stock, and on synthetic series built to break arithmetic.
function agree(pairs, name) {
  T.fits(pairs).forEach((quick, i) => {
    const slow = T.fit(pairs, i);
    assert.deepEqual(quick, slow && {beta: slow.beta, r2: slow.r2, start: slow.start, end: slow.end}, name + ' at ' + i);
  });
}
for (const {ticker, pairs} of issuers) agree(pairs, ticker);
const day = i => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
const series = (n, coin, stock) => Array.from({length: n}, (_, i) => [day(i), coin(i), stock(i), coin(i), '', i]);
agree(series(67, i => i ? 100 : 99, i => 50 + Math.cos(i)), 'one move, then a flat coin');
agree(series(300, i => i === 70 ? 1e6 : 100, i => 50 + Math.cos(i)), 'a spike enters and leaves');
agree(series(300, i => 100 + 1e-7 * Math.sin(i) + (i < 90 ? 20 * Math.sin(i * i) : 0), i => 50 + Math.cos(i)), 'noise to near silence');
agree(series(300, () => 100, i => 50 + Math.cos(i)), 'flat coin');
agree(series(65, i => 100 * 1.01 ** i, i => 50 + Math.cos(i)), 'constant growth');
agree(series(64, i => i === 63 ? 1e200 : 100 + Math.sin(i), i => i === 63 ? 1e200 : 50 + Math.cos(i)), 'overflow');
agree(series(300, i => 1e-300 * (2 + Math.sin(i)), i => 1e300 * (2 + Math.cos(i))), 'extreme prices');
let seed = 7;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
for (let k = 0; k < 40; k++) {
  const scale = 10 ** (-6 * random()), walk = () => { let v = 100; return Array.from({length: 320}, () => v *= 1 + (random() - .5) * (random() < .03 ? 1 : scale)); };
  const a = walk(), b = walk();
  agree(series(320, i => a[i], i => b[i]), 'random walk ' + k);
}
const {pairs} = issuers[0];
const changed = structuredClone(pairs);
changed.at(-2)[1] *= 2;
const before = T.scan([issuers[0]], 1)[0];
const after = T.scan([{...issuers[0],pairs:changed}], 1)[0];
assert.equal(before.beta, after.beta);
assert.notEqual(before.residual, after.residual);
const earlier = pairs.at(-3)[0];
assert.deepEqual(T.scan([issuers[0]], 1, earlier), T.scan([{...issuers[0], pairs:changed}], 1, earlier));
for (const bad of [null, 0, -1, Infinity, NaN]) {
  const copy = structuredClone(pairs);
  copy.at(-4)[2] = bad;
  assert.equal(T.fit(copy, copy.length - 1), null);
  assert.equal(T.scan([{...issuers[0],pairs:copy}])[0].residual, null);
}
// Dropping the close before the last one removes the one-session move. It must not become a two-session move.
const broken = pairs.filter((_, i) => i !== pairs.length - 2);
const gap = T.scan([{...issuers[0],pairs:broken}])[0];
assert.match(gap.reason,/No free price 1 session earlier/);
assert.equal(gap.stockReturn, null);
const short = T.scan([{...issuers[0],pairs:pairs.slice(-65)}])[0];
assert.match(short.reason,/Too few closes/);
assert.equal(short.stockReturn, before.stockReturn);  // the move itself is known
const stretched = pairs.map((r, i) => i < pairs.length - 30 ? r.with(5, r[5] - 200) : r);
assert.equal(T.fit(stretched, stretched.length - 1), null);
assert.equal(T.fit(pairs.map(([d,c,s]) => [d,pairs[0][1],s]), pairs.length - 1),null);
assert.equal(T.fit(pairs, 62), null);
assert.equal(T.fit(pairs, pairs.length), null);
const moves = T.scan(issuers,1);
const [header, first, ...other] = T.csv(moves, 1).trim().split('\r\n');
assert.equal(other.length, 9);
const cells = first.split(',');
assert.equal(cells.length, header.split(',').length);
close(+cells[header.split(',').indexOf('residual')], moves[0].residual);
close(+cells[6] / +cells[5] - 1, moves[0].stockReturn);
close(+cells[8] / +cells[7] - 1, moves[0].coinReturn);
assert.match(first, /SEC close or IEX last trade in USD/);
assert.match(first, /Uniswap 10-minute average at US stock close/);
assert.match(other.at(-1), /Uniswap 10-minute average at US stock close/);
// A broken row after the chosen date must not stop a scan that ends before it.
assert.deepEqual(T.scan([{...issuers[0], pairs: [...pairs, null]}], 1, pairs.at(-1)[0]), T.scan([issuers[0]], 1, pairs.at(-1)[0]));
assert.throws(() => T.scan(issuers,2), RangeError);
console.log(verified, 'ticker-window checks passed. Ten issuers, three windows, shared and independent dates, lag, counts and missing marks.');
