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
const panel=data['trader-prices.json']
// A stock without a price on the last session shows that price's date and no return beside its peers.
{
  const old=structuredClone(data), t=old['trader-prices.json']
  t.stocks.MSTR[t.days.length-1]=null
  const row=Market.build(old).scan(1).find(x=>x.ticker==='MSTR')
  assert.ok(row.stale && row.stockReturn===null && row.residual===null && !row.parts)
  assert.equal(row.priceDate,t.days[t.stocks.MSTR.findLastIndex(v=>v!=null)])
}
for (const n of [1,5,21]) {
  for (const x of model.scan(n)) {
    if (x.stockEnd === undefined) assert.ok(x.reason && !x.parts)
    else assert.equal(x.price,x.stockEnd)
    if (x.parts) close(Object.values(x.parts).reduce((a,b)=>a+b,0),x.price-x.stockStart)
  }
  for (const coin of ['BTC','ETH','SOL']) {
    const s=panel.coins[coin], b=model.benchmark(coin,n)
    close(b.change,s.at(-1)[0]/s.at(-1-n)[0]-1)
  }
}
