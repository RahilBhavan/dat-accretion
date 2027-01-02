const test = require('node:test')
const assert = require('node:assert/strict')
const M = require('../../site/trader-model.js')
const T = require('../../site/trader-tape.js')
const data = Object.fromEntries(['playbook.json','weekly-seven.json','trader-prices.json']
  .map(name=>[name,require('../../site/'+name)]))
const universe = T.universe(data)
const near = (x,y) => assert.ok(Math.abs(x-y)<1e-7, x+' != '+y)
function ticket({pairs},shares) {
  const [date,spot,stock] = pairs.at(-1)
  return {shares,date,spot,stock,budget:500,ratio:1.25,bps:10}
}
test('Both sides and all tickers reconcile to signed leg quantities, zero and budget prices',()=>{
  for (const issuer of universe) for (const shares of [-1100,1100]) {
    const p=ticket(issuer,shares)
    const c=p.spot*.95, s=p.stock*1.1
    const r=M.stress(p,s,c)
    near(r.equity,shares*p.stock*.1)
    near(r.hedge,shares*p.stock*1.25*.05)
    near(r.cost,Math.abs(shares)*p.stock*1.25*.001)
    near(M.stress(p,r.flat,c).pnl,0)
    if (r.limit>0) near(M.stress(p,r.limit,c).pnl,-p.budget)
    assert.equal(M.stress(p,-s,c),null)
    assert.equal(M.stress(p,NaN,c),null)
    assert.equal(M.stress(p,s,0),null)
    assert.equal(M.stress({...p,bps:-1},s,c),null)
    assert.equal(M.stress({...p,shares:0},s,c),null)
  }
})
test('Backing ties to filed weeks, excludes later filings and suppresses nonpositive multiples',()=>{
  for (const {ticker,pairs} of universe) {
    const [date,c,s]=pairs.at(-1)
    assert.equal(M.backing(data,ticker,'1900-01-01',s,c),null)
    const b=M.backing(data,ticker,date,s,c)
    assert.ok(b.filed<=date)
    if (b.value<=0) assert.equal(b.multiple,null)
    const firm=data['playbook.json'].firms[ticker]
    if (firm) {
      const w=firm.weeks.at(-1)
      near(M.backing(data,ticker,w.filed,w.s,w.p).value,w.p*w.n)
    } else {
      const w=data['weekly-seven.json'].firms[ticker].balances.find(v=>v.end===b.end&&v.filed===b.filed)
      near(b.value,(w.units*c+w.cash+w.other-w.debt-w.claims)/w.shares)
    }
  }
})
test('Shared stress includes only identical adjacent intervals, across all ten series',()=>{
  const all=Object.fromEntries(universe.map((x,i)=>[x.ticker,ticket(x,i%2?-100:100)]))
  const result=M.portfolio(universe,all)
  assert.ok(result.length > 0 && result.length <= 63)
  for (const row of result) {
    let expected=0
    for (const x of universe) {
      const p=all[x.ticker]
      const a=x.pairs.find(r=>r[0]===row.start),b=x.pairs.find(r=>r[0]===row.end)
      assert.ok(Date.parse(row.end)-Date.parse(row.start)<=7*86400000)
      expected+=p.shares*p.stock*(b[2]/a[2]-1-p.ratio*(b[1]/a[1]-1))-Math.abs(p.shares*p.stock*p.ratio)*p.bps/10000
    }
    near(row.pnl,expected)
  }
  const date=result.at(-1).start
  const damaged=universe.map((x,i)=>i?x:{...x,pairs:x.pairs.filter(r=>r[0]!==date)})
  assert.ok(!M.portfolio(damaged,all).some(x=>x.start===date || x.end===date))  // the gap applies to every stock
})
