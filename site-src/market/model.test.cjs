const assert = require('node:assert/strict')
const Market = require('../../site/market-model.js')
const Trader = require('../../site/trader-model.js')
const data = Object.fromEntries(['playbook','weekly-seven','trader-prices','fundamentals']
  .map(key => [key+'.json',require('../../site/'+key+'.json')]))
const model = Market.build(data)
assert.equal(model.issuers.length,10)
const close = (a,b) => assert.ok(Number.isFinite(a) && Math.abs(a-b)<1e-8,a+' vs '+b)
for (const x of model.issuers) {
  const [date,coin,price] = x.pairs.at(-1)
  const expected = Trader.backing(data,x.ticker,date,price,coin)
  close(x.b.net,expected.value)
  close(x.b.grossM,price*x.b.shares/(coin*x.b.units))
  if (expected.value<=0) assert.equal(x.net,null)
  else close(x.net,expected.multiple)
  for (const [i,b] of x.h.rows.entries()) {
    if (b) assert.ok(b.source.filed<=x.pairs[i][0] && b.end<=x.pairs[i][0])
    for (const n of [1,5,21]) {
      if (i<n) continue
      const a=x.h.rows[i-n], parts=Market.bridge(a,b)
      if (a?.net>0 && b?.net>0) close(Object.values(parts).reduce((u,v)=>u+v,0),b.stock-a.stock)
      else assert.equal(parts,null)
    }
  }
  const prior=x.h.rows.slice(-64,-1).filter(b=>b?.net>0)
  assert.equal(x.h.count,prior.length)
  if (x.net && prior.length>=20) close(x.rank,prior.filter(b=>b.netM<=x.net).length/prior.length)
  else assert.equal(x.rank,null)
  assert.equal(Market.history(x.firm,x.pairs.slice(-20)).percentile,null)
  assert.equal(Market.balance(x.firm,date,NaN,price),null)
  assert.equal(Market.balance(x.firm,'1900-01-01',coin,price),null)
  if (!x.b.core) assert.equal(x.obligations,null)
}
const strategy=model.issuers.find(x=>x.ticker==='MSTR')
if (strategy.b.source===strategy.firm.weeks.at(-1)) {
  assert.ok(strategy.obligations.annual>0)
  assert.ok(strategy.obligations.notes.every(n=>!n.converted && n.face>0))
}
for (const n of [1,5,21]) for (const x of model.scan(n)) {
  assert.equal(x.price,x.stockEnd)
  if (x.parts) close(Object.values(x.parts).reduce((a,b)=>a+b,0),x.price-x.stockStart)
}
