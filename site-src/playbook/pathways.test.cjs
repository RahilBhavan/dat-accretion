const assert = require('node:assert/strict');
const M = require('../../site/pathways-model.js');
const {firms} = require('../../site/playbook.json');
const snapshot = M.snapshot(firms);
const initial = {until:M.dates[0],exercise:1,roll:0,rate:.12,price:snapshot.issue,move:0,limit:M.shelf};
const [base,retire,common,preferred,sale] = M.run(snapshot,initial);
assert.equal(base.raise,3370e6);
assert.equal(base.added,54714927);
assert.equal(Math.round(base.net),121315);
assert.equal(base.ledger[1].gap,1870e6);
assert.equal(base.ledger[1].pooled,0);
assert.equal(Math.round(base.ledger[2].pooled),1489610188);
assert.equal(sale.raise,base.raise);
assert.ok(sale.sold>0 && common.gross>retire.gross && preferred.dividends>base.dividends);
assert.equal(M.run(snapshot,{...initial,limit:0})[0].net,null);
assert.equal(M.run(snapshot,{...initial,exercise:.5,roll:.5})[0].raise,0);
assert.throws(()=>M.run(snapshot,{...initial,price:0}));
assert.throws(()=>M.snapshot({...firms,MSTR:{...firms.MSTR,weeks:[]}}));
for(const exercise of [0,.5,1]) for(const roll of [0,.5,1]){
  const rows=M.run(snapshot,{...initial,exercise,roll,until:M.dates[2]});
  for(const row of rows){
    assert.equal(row.debt,6713659000*roll);
    assert.ok(row.ledger.every(e=>e.designated>=e.floor));
    assert.ok(Number.isFinite(row.net));
  }
}
assert.equal(M.staking(firms,0,0)[0].draw,33130851);
assert.equal(M.staking(firms,-50,2.57)[0].needed.toFixed(3),'0.816');
assert.equal(M.staking(firms,0,2.57)[1].date,'2026-11-02');
console.log('Reserve, funding policies, partial puts and staking passed');
