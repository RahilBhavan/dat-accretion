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

// Independent raw-sums regression on the prior 63 observations only.
function check(pairs, end, n) {
  let x = 0, y = 0, xx = 0, xy = 0, yy = 0;
  for (let i = end - n - 63; i < end - n; i++) {
    const a = pairs[i][1] / pairs[i - 1][1] - 1;
    const b = pairs[i][2] / pairs[i - 1][2] - 1;
    x += a; y += b; xx += a * a; xy += a * b; yy += b * b;
  }
  const beta = (xy * 63 - x * y) / (xx * 63 - x * x);
  const r2 = beta * (xy * 63 - x * y) / (yy * 63 - y * y);
  const move = c => pairs[end][c] / pairs[end - n][c] - 1;
  return {beta, r2, residual: move(2) - beta * move(1)};
}
let verified = 0;
for (const n of [1,5,21]) {
  const dates = T.sharedDates(issuers, n);
  assert.ok(dates.length);
  for (const date of [null, ...dates]) {
    const scan = T.scan(issuers, n, date);
    for (const [i, row] of scan.entries()) {
      verified++;
      const p = issuers[i].pairs;
      const end = date ? p.findIndex(r => r[0] === date) : p.length - 1;
      const expected = check(p, end, n);
      assert.equal(row.date, p[end][0]);
      assert.equal(row.start, p[end - n][0]);
      assert.equal(row.fitEnd, p[end - n - 1][0]);
      close(row.midnightGap, row.stockReturn - expected.beta * (p[end][3]/p[end-n][3]-1));
      assert.equal(row.closeUTC,p[end][4]);
      close(row.beta, expected.beta);
      close(row.residual, expected.residual);
      close(row.r2, expected.r2);
      const prior = [];
      for (let j = 64 + n; j <= end - n; j++) prior.push(check(p,j,n).residual);
      assert.equal(row.prior, prior.length);
      assert.equal(row.asLarge, prior.filter(d => Math.abs(d) >= Math.abs(expected.residual)).length);
    }
  }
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
const broken = pairs.slice();
broken.splice(-3,1);
assert.match(T.scan([issuers[0],{...issuers[0],pairs:broken}])[1].reason,/Gap/);
assert.match(T.scan([{...issuers[0],pairs:pairs.slice(-65)}])[0].reason,/Short/);
assert.equal(T.fit(pairs.map(([d,c,s]) => [d,pairs[0][1],s]), pairs.length - 1),null);
assert.equal(T.fit(pairs, 62), null);
assert.equal(T.fit(pairs, pairs.length), null);
const moves = T.scan(issuers,5);
const [header, first, ...other] = T.csv(moves, 5).trim().split('\r\n');
assert.equal(other.length, 9);
const cells = first.split(',');
assert.equal(cells.length, header.split(',').length);
close(+cells[header.split(',').indexOf('residual')], moves[0].residual);
close(+cells[6] / +cells[5] - 1, moves[0].stockReturn);
close(+cells[8] / +cells[7] - 1, moves[0].coinReturn);
assert.match(first, /Uniswap 10-minute average at US stock close/);
assert.match(other.at(-1), /Uniswap 10-minute average at US stock close/);
assert.throws(() => T.scan(issuers,2), RangeError);
console.log(verified, 'ticker-window checks passed. Ten issuers, three windows, shared and independent dates, lag, counts and missing marks.');
