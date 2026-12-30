'use strict';
const assert = require('node:assert/strict');
const data = require('../../site/weekly-seven.json');
const { net, bridge, weekly } = require('../../site/weekly-seven.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-13, a + ' != ' + b);
assert.equal(Object.keys(data.firms).length, 7);
let pairs = 0;
for (const [ticker, { balances, coin, updates }] of Object.entries(data.firms)) {
  const marks = data.marks[coin];
  assert.equal(marks.at(-1)[0], data.cutoff);
  for (const event of [...balances, ...updates]) {
    assert.match(event.url, /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\//);
    assert.ok(event.filed <= data.cutoff);
  }
  for (const [i, b] of balances.entries()) {
    assert.ok(b.end <= b.filed && b.units > 0 && b.shares > 0 && b.price > 0);
    if (i) assert.ok(balances[i - 1].end < b.end);
    for (const a of balances.slice(0, i)) {
      const z = bridge(a, b);
      near(z.start + z.priceEffect + z.fixed, z.end);
      near(z.fixed, net(b) - net(a, b.price));
      near(z.fixed, z.units + z.cash + z.other + z.debt + z.claims + z.shares);
      pairs++;
    }
  }
  for (const basis of ['filed', 'end']) {
    const rows = weekly(data, ticker, basis);
    assert.ok(rows.length >= 2);
    for (const [i, r] of rows.entries()) {
      assert.ok(r.b[basis] <= r.day && r.price > 0);
      assert.equal(r.b, balances.filter((b) => b[basis] <= r.day).at(-1));
      if (i) {
        assert.ok(rows[i - 1].day < r.day);
        near(r.n - rows[i - 1].n, r.change.priceEffect + r.change.fixed);
        if (!r.updated) near(r.change.fixed, 0);
      }
    }
  }
}
const strive = data.firms.ASST.balances;
assert.equal(strive.length, 27);
near(
  net(strive.at(-1)),
  (44444 + (439200000 + 49874000 - 100 * (14030176 + 7177904)) / strive.at(-1).price) / 131857778,
);
assert.equal(data.firms.UPXI.balances.at(-1).shares, 88428457);
assert.equal(data.firms.FWDI.balances[0].filed, '2026-10-01');
console.log('Seven issuer bridges reconcile across', pairs, 'periods and both weekly timing modes');
