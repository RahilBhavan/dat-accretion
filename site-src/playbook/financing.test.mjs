import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const load = createRequire(import.meta.url);
const {firms} = load('../../site/playbook.json');
const {compare, replay, simulate} = load('../../site/financing-model.js');
const {attribution, payout} = load('../../site/playbook-model.js');
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-11, a+' vs '+b);

for (const f of Object.values(firms)) {
  for (let i=0; i<f.weeks.length-1; i++) {
    for (let j=i+1; j<f.weeks.length; j++) {
      const a=f.weeks[i], b=f.weeks[j];
      const x=compare(a,b,b.p,f);
      near(x.end.fixed,b.n);
      if(x.cross) near(compare(a,b,x.cross,f).delta,0);
      const v=attribution(f.weeks.slice(i+1,j+1));
      near(v.afterCarry+v.price+v.itm_flip+v.residual,b.n-a.n);
    }
  }
}
const f=firms.MSTR;
const weeks=f.weeks.filter(w=>w.week_end>='2026-11-29' && w.week_end<='2026-12-27');
const a=weeks[0], b=weeks.at(-1);
assert.equal(compare(a,a,100,f).cross,null);
assert.throws(()=>compare(a,b,0,f),RangeError);
const fixed=compare(a,b,49400,f);
assert.equal(Math.round(fixed.cross),49038);
assert.equal(Math.round(fixed.delta*1e8),-77);
assert.equal(Math.round(compare(a,b,40000,f).delta*1e8),2364);
assert.equal(Math.round(compare(a,b,60000,f).delta*1e8),-1911);
const paid=compare({...a,R:a.R-69800000},b,49400,f);
assert.equal(Math.round(paid.cross),50576);
assert.equal(Math.round(paid.delta*1e8),249);
const breakdown=attribution(weeks.slice(1));
assert.deepEqual([breakdown.afterCarry-breakdown.carry,breakdown.carry,breakdown.price,breakdown.residual,b.n-a.n]
  .map(x=>Math.round(x*1e8)),[885,-334,-12696,13,-12132]);
const [actual,hold,btc,retire,cash,sell]=replay(weeks,f);
near(actual.n,b.n);
assert.equal(hold.cash,a.R-69800000);
assert.equal(sell.cash,a.R);
assert.equal(cash.cash,hold.cash+1614100000);
assert.ok(btc.gross>cash.gross && sell.gross<hold.gross);
assert.ok(retire.annual<actual.annual);
assert.equal(Math.round((hold.annual-actual.annual)/1e5),1486);
assert.equal(replay([{...a,R:0},weeks[1]],f)[1].failed,weeks[1].week_end);

// Synthetic flat market. Every path pays a full year of dividends at the opening rate.
const config={drift:0,volatility:0,common:0,preferred:0,quote:100,rate:.12,other:0};
const flat=simulate(b,f,config,4);
for(const row of flat){
  assert.equal(row.completed,4);
  near(row.low,row.high);
  near(row.median,b.n-payout(b,f)/b.S/b.p);
}
const short=simulate({...b,R:0},f,config,4);
assert.equal(short[0].completed,0);
assert.equal(short[0].median,null);
assert.equal(short[4].completed,4);
const varying={...config,volatility:.6,common:1e8,preferred:25e6};
const sample=simulate(b,f,varying,48);
assert.deepEqual(sample,simulate(b,f,varying,48));
assert.ok(sample[5].annual>sample[0].annual && sample[2].annual<sample[0].annual);
assert.ok(sample.every(r=>r.low<=r.median && r.median<=r.high));
const compressed=simulate(b,f,{...config,common:1e8,relative:-.5},2);
const stable=simulate(b,f,{...config,common:1e8},2);
assert.ok(compressed[1].gross<stable[1].gross);
console.log('Financing comparisons, December study, replay and synthetic paths passed');
