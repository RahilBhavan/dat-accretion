const test = require('node:test')
const assert = require('node:assert/strict')
const T = require('../../site/deployment-model.js')
const R = require('../../site/deployment-history.js')
const c = T.defaults
const flat = { px: Array(25).fill(c.spot), high: c.spot }
const near = (a, b, tolerance = 1e-6) => assert(Math.abs(a - b) < tolerance, a + ' != ' + b)

test('lookback includes the prior year only, windows include 24 forward returns', () => {
  assert.equal(R.length, 120)
  const returns = Array(37).fill(0)
  returns[0] = -0.75
  returns[12] = -0.5
  returns[13] = 1
  const p = T.historical(returns, 13, c.spot)
  assert.equal(p.high, 100000)
  assert.equal(p.px[1], 100000)
  assert.equal(p.px.length, 25)
  assert.throws(() => T.historical(R, 97, c.spot))
  assert.throws(() => T.historical(R, 11, c.spot))
})
test('seed fixes log volatility and terminal growth', () => {
  const cfg = { ...c, drift: 12 }
  const p = T.synthetic(cfg)
  assert.deepEqual(p, T.synthetic(cfg))
  near(p.px[24], cfg.spot * 1.12 ** 2)
  const x = p.px.slice(1).map((v, i) => Math.log(v / p.px[i]) - Math.log(1.12) / 12)
  near(Math.sqrt((x.reduce((s, r) => s + r * r, 0) / 24) * 12), 0.55)
})
test('cash, coin flows and NAV reconcile each month for every replay', () => {
  for (let start = 12; start <= 96; start++) {
    for (const r of T.compare(c, T.historical(R, start, c.spot))) {
      assert.equal(r.ledger.length, 25)
      let cash = c.cash + r.net,
        coins = (c.assets * 1e6) / c.spot,
        pref = r.issued ? c.face : 0
      for (const p of r.ledger) {
        near(p.dividend, p.m ? pref * 0.01 : 0)
        near(p.income, p.m ? (cash * 0.04) / 12 : 0)
        cash +=
          p.income -
          p.dividend +
          ((p.sale * 0.995 - p.buy * 1.005) * p.price) / 1e6 -
          p.commonCash -
          p.prefCash
        coins += p.buy - p.sale
        near(p.cash, cash)
        near(p.coins, coins)
        near(p.nav * p.shares, (coins * p.price) / 1e6 + cash - c.senior - p.pref)
        near(p.sats, (p.nav / p.price) * 1e8)
        pref = p.pref
      }
      assert(
        r.cost + r.repurchased + r.ledger.reduce((a, p) => a + p.prefCash, 0) <= r.deployable + 1e-6,
      )
    }
  }
})
test('fees, carry, schedules and break-even match independent cash math', () => {
  const [base, now, one, two] = T.compare(c, flat)
  near(now.net, 990)
  near(now.avg, 50250)
  near(now.paid, 240)
  near(base.paid, 0)
  near(two.bought, now.bought)
  assert(two.nav > one.nav && one.nav > now.nav)
  const target = T.breakEven(two, now)
  near(two.nav + (((two.cost * 1e6) / target - two.bought) * c.spot) / 1e6 / c.shares, now.nav)
  const growth = (1 + 0.04 / 12) ** 12
  const h = T.hurdles(c)
  near(h.cash, 990 * growth - (10 * (growth - 1)) / (0.04 / 12))
  near(h.cash / (1 + h.parChange / 100) / 1.005, c.face)
  near(T.hurdles({ ...c, yieldPct: 0 }).drag, 120)
  assert.equal(T.hurdles({ ...c, issue: 10, coupon: 50 }).parChange, null)
  assert.equal(T.run({ ...c, step: 3 }, flat, 2).ledger.filter((p) => p.buy).length, 4)
})
test('designated cash cannot finance trades, pays dividends before general funds', () => {
  const r = T.run({ ...c, reservePct: 50 }, flat, 1)
  near(r.cost, 495)
  near(r.ledger[0].reserve, 495)
  near(r.reserve, 255)
  near(r.cash, c.cash + r.net - r.cost + r.earned - r.paid)
  assert.equal(T.run({ ...c, reservePct: 100 }, flat, 3).bought, 0)
})
test('drawdown doubles current tranche without seeing a future reversal', () => {
  const p = structuredClone(flat)
  p.px[1] *= 0.7
  const r = T.run(c, p, 4)
  near(r.ledger[1].buy * 0.7, 2 * r.ledger[0].buy)
  const other = structuredClone(p)
  other.px[12] *= 10
  for (const id of [4, 5])
    assert.deepEqual(T.run(c, p, id).ledger.slice(0, 12), T.run(c, other, id).ledger.slice(0, 12))
})
test('preferred retirement precedes common repurchases and reduces subsequent charges', () => {
  const cfg = { ...c, prefMark: 90, commonMark: 75 }
  const r = T.run(cfg, flat, 5)
  assert(r.ledger[0].prefCash > 0 && !r.ledger[0].commonCash)
  near(r.ledger[1].dividend, r.ledger[0].pref * 0.01)
  const common = T.run({ ...cfg, prefMark: 105, months: 1 }, flat, 5)
  near(common.shares, 95)
  assert(common.bought > 0)
})
test('skipped issues and exhausted liquidity are excluded and signaled', () => {
  const cfg = { ...c, gate: 1, issue: 98 }
  assert.deepEqual(T.run(cfg, flat, 3).ledger, T.run(c, flat, 0).ledger)
  assert.equal(T.rolling(cfg, R)[3].skipped, 85)
  const stressed = { ...c, issue: 10, coupon: 50, cash: 100, assets: 1, senior: 0 }
  const r = T.run(stressed, { ...flat, px: [c.spot, ...Array(24).fill(1)] }, 1)
  assert.equal(r.failed, 1)
  assert(r.shortfall > 40)
  assert.equal(T.rolling(stressed, Array(120).fill(0))[3].failed, 85)
  assert(T.run({ ...c, cash: 100 }, flat, 1).sold > 0)
  assert.throws(() => T.run({ ...c, cash: 0 }, flat, 1))
  assert.throws(() => T.run({ ...c, step: 2 }, flat, 1))
})
test('research table and financing counterfactuals', () => {
  for (const [gate, n, higher, base] of [
    [0, 85, [27, 25, 26, 21], [63, 63, 62, 59, 63]],
    [1, 39, [10, 9, 10, 10], [29, 24, 23, 20, 29]],
  ]) {
    const rows = T.rolling({ ...c, gate }, R)
    assert(rows.every((r) => r.n === n && r.failed === 0))
    assert.deepEqual(
      rows.slice(2).map((r) => r.wins),
      higher,
    )
    assert.deepEqual(
      T.rolling({ ...c, gate }, R, 0)
        .slice(1)
        .map((r) => r.wins),
      base,
    )
    if (!gate)
      assert.deepEqual(
        rows.slice(2).map((r) => r.median.toFixed(2)),
        ['-9.22', '-16.91', '-11.86', '-16.57'],
      )
  }
})
test('an exact threshold triggers acceleration and a failed raise retains funding details', () => {
  const p = structuredClone(flat)
  p.px[1] *= 0.8
  const r = T.run(c, p, 4)
  near(r.ledger[1].buy * 0.8, 2 * r.ledger[0].buy)
  const fail = T.run({ ...c, cash: 100, senior: 0, assets: 1, coupon: 50, issue: 10 }, flat, 1)
  near(fail.net, 99)
  near(fail.deployable, 99)
  assert.equal(fail.failed, 3)
})
