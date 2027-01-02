// node site-src/playbook/model.test.mjs: the Playbook's arithmetic against the filed weeks in site/playbook.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../../site/playbook-model.js');
const DATA = JSON.parse(readFileSync(new URL('../../site/playbook.json', import.meta.url)));
const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-30), `${msg}: ${a} vs ${b}`);
const firms = Object.entries(DATA.firms), last = f => f.weeks.at(-1);

// 1. The JavaScript net() gives the engine's n and m for every filed week.
for (const [k, f] of firms) for (const w of f.weeks) {
  const x = M.net(w, f);
  near(x.n, w.n, 1e-12, `${k} ${w.week_end} n`);
  near(x.m, w.m, 1e-12, `${k} ${w.week_end} m`);
}

// 2. A small trade matches method.md's five first-order formulas, and has the formula's sign.
for (const [k, f] of firms) {
  const w = M.start(f), x = M.net(w, f), usd = 1e4, unit = usd / (w.p * x.S);
  const common = unit * (1 - 1 / x.m), pref = w.q ? unit * (1 - 1 / w.q) : 0;
  const run = (source, what) => M.simulate(w, f, { source, what, usd, cost: 0 });
  near(run('common', 'hold').sourceDn, common, 1e-3, `${k} issue common`);
  near(run('cash', 'common').useDn, -common, 1e-3, `${k} buy back common`);
  assert.ok(Math.abs(run('cash', 'coins').after.n / x.n - 1) < 1e-12, `${k} coins are neutral`);
  if (f.pref) {
    near(run('pref', 'hold').sourceDn, pref, 1e-3, `${k} issue preferred`);
    near(run('cash', 'pref').useDn, -pref, 1e-3, `${k} retire preferred`);
  }
}

// 3. A trade at break-even does nothing; the start state is never changed; limits raise.
{
  const f = DATA.firms.BMNR, w = M.start(f), n = M.net(w, f).n, even = { ...w, s: w.p * n };
  assert.ok(Math.abs(M.simulate(even, f, { source: 'cash', what: 'common', usd: 1e6, cost: 0 }).after.n / M.net(even, f).n - 1) < 1e-9);
  assert.equal(M.net(w, f).n, n);
  assert.throws(() => M.simulate(w, f, { source: 'cash', what: 'common', usd: w.R + 1, cost: 0 }), M.Limit);
  assert.throws(() => M.simulate(w, f, { source: 'coins', what: 'pref', usd: 1e9, cost: 0 }), M.Limit);
  assert.throws(() => M.simulate(w, f, { source: 'coins', what: 'common', usd: 1e12, cost: 0 }), M.Limit);
}

// 4. Replay: a rule that never fires leaves the filed path; costs lower the result; a buyback above m = 1 subtracts.
for (const [k, f] of firms) {
  const r = M.replay(f, { rule: 'buyback', limit: 0, usd: 1e7, source: 'coins', cost: 0 });
  assert.equal(r.trades, 0);
  for (const x of r.rows) near(x.rule, x.filed, 1e-12, `${k} ${x.week_end} idle rule`);
}
{
  const f = DATA.firms.BMNR, at = cost => M.replay(f, { rule: 'buyback', limit: 1, usd: 5e7, source: 'coins', cost });
  assert.ok(at(0).trades > 0 && at(.05).change < at(0).change);
  const w = f.weeks.find(x => x.m > 1.02 && !x.partial), one = { ...f, weeks: [w, { ...w }] };
  assert.ok(M.replay(one, { rule: 'buyback', limit: 9, usd: 5e7, source: 'coins', cost: 0 }).change < 0);
  // Cash funding stops when the cash runs out, and says so.
  const c = M.replay(f, { rule: 'buyback', limit: 9, usd: 4e8, source: 'cash', cost: 0 });
  assert.ok(c.short > 0 && c.covered > 0 && c.rows.every(x => x.state.R >= 0), 'cash never goes below zero');
  const p = M.replay(f, { rule: 'retire', limit: 9, usd: 5e7, source: 'coins', cost: 0 });
  assert.ok(p.rows.every(x => (x.state.prefs.BMNP || 0) >= 0), 'preferred never goes below zero');
}
{ // Retiring preferred before the firm did: the filed purchase's cash is kept, so no money is spent twice.
  const w = { week_end: 'a', C: 100, R: 1000, p: 10, s: 5, q: .5, common: 100, prefs: { X: 400 }, options: [], sales: [], retired: { usd: 0, units: 0 } };
  const f = { pref: 'X', converts: [], conv: {}, rates: {}, weeks: [w, { ...w, week_end: 'b' }, { ...w, week_end: 'c', q: 2, R: 800, prefs: { X: 0 }, retired: { usd: 200, units: 400 } }] };
  const r = M.replay(f, { rule: 'retire', limit: 1, usd: 200, source: 'cash', cost: 0 });
  assert.equal(r.trades, 1); assert.equal(r.retired, 400);
  assert.equal(r.end.state.R, 800); near(r.end.rule, M.net(f.weeks[2], f).n, 1e-12, "same balance as filed");
}
{ // Skipping one filed sale, with fewer coins held, gives back that sale's own effect.
  const f = DATA.firms.SBET, r = M.replay(f, { rule: 'skip', limit: 9, usd: 0, source: 'coins', cost: 0 });
  const sales = f.weeks.flatMap(w => w.sales);
  assert.equal(r.spent, sales.reduce((a, x) => a + x.usd, 0));
  near(-r.d.common, sales.reduce((a, x) => a + x.units, 0), 1e-9, 'shares left out');
}

// 5. Stress: no fall is no change; at the zero price net coins are zero.
for (const [k, f] of firms) {
  const w = last(f), z = M.stress(w, f, 0);
  assert.ok(Math.abs(z.change) < 1e-12);
  if (z.zero > 0) assert.ok(Math.abs(M.stress(w, f, 1 - z.zero / w.p).n / z.n) < 1e-9, `${k} zero price`);
  else assert.ok(M.stress(w, f, .5).change >= 0, `${k} holds more cash than claims`);
}

// 6. Deal: selling at the break-even price is neutral, as are warrants struck at net coin value.
{
  const b = { n: .004, S: 2e8, p: 2000, shares: 1e7, fee: .02 };
  const even = M.deal({ ...b, price: 8 / .98, warrants: 1e7, strike: 8 });
  assert.ok(Math.abs(even.sold) < 1e-12 && Math.abs(even.exercised) < 1e-12);
  near(even.breakEven, 8 / .98, 1e-12, 'break-even price');
  assert.ok(M.deal({ ...b, price: 7, warrants: 0, strike: 0 }).sold < 0);
}

// One year of preferred costs, ETH reward conversion and funding gaps.
for (const [k,f] of firms) {
  const w = last(f), opts = {move:0, coupon:f.rates[f.pref] || 0, outflow:0, stake:0, reward:0};
  const base = M.funding(w,f,opts);
  near(base.dividends,M.payout(w,f),1e-12,k + ' dividend reconciliation');
  near(base.remaining,w.n*w.S*w.p-base.dividends,1e-12,k + ' treasury after payouts');
  const shock = M.funding(w,f,{...opts,move:-.5,stake:.5,reward:.04,outflow:w.R+1e9});
  near(shock.rewards,f.coin === 'BTC' ? 0 : w.C*w.p*.01,1e-12,k + ' cash rewards');
  near(shock.gap,Math.max(0,1e9+base.dividends-shock.rewards),1e-12,k + ' funding gap');
  if (f.coin === 'ETH') near(shock.required*w.C*w.p*.25,1e9+base.dividends,1e-12,k + ' required staking yield');
  else assert.equal(shock.required,null);
}

for (const [k,f] of firms) for (const a of f.weeks) for (const b of f.weeks) {
  const x = M.bridge(a,b);
  near(a.s+x.coin+x.backing+x.multiple,b.s,1e-12,k + ' stock price bridge');
}
console.log('playbook model: all checks pass');

await import('./financing.test.mjs');
await import('./pathways.test.cjs');
import './weekly-seven.test.cjs';
