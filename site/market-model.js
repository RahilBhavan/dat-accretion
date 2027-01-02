// Dated reconstructions. Share definitions differ across the two filing sets.
;(function(root){
  'use strict'
  const node = typeof module !== 'undefined' && module.exports
  const play = node ? require('./playbook-model.js') : root.PlaybookModel
  const tape = node ? require('./trader-tape.js') : root.TraderTape
  const events = node ? require('./trader-events.js') : root.TraderEvents
  const research = node ? require('./research-model.js') : root.ResearchModel
  const finite = Number.isFinite

  function balance(firm, day, spot, stock) {
    const core = !!firm.weeks
    const source = (firm.weeks || firm.balances)
      .filter(x => x.filed && x.filed <= day && (x.week_end || x.end) <= day)
      .sort((a,b) => (a.end || a.week_end).localeCompare(b.end || b.week_end) ||
        a.filed.localeCompare(b.filed)).at(-1)
    if (!source || !(spot > 0 && stock > 0)) return null
    const b = core ? play.net({...source,p:spot,s:stock},firm) : null
    const [units,cash,debt,prefs,shares] = core ?
      [source.C,source.R,b.D,b.F,b.S] :
      [source.units,finite(source.other) && finite(source.cash) ? source.other + source.cash : null,
        source.debt,source.claims,source.shares]
    if (![units,cash,debt,prefs,shares,stock,spot].every(finite) || shares<=0 || units<=0) return null
    const gross=units*spot/shares, net=gross+(cash-debt-prefs)/shares
    return {source,core,units,cash,debt,prefs,shares,net,gross,stock,spot,
      end:source.week_end || source.end, grossM:stock/gross, netM:net>0 ? stock/net : null}
  }

  // Sequential USD/share bridge. Hold the opening multiple fixed until the final step.
  function bridge(a,b) {
    if (!a?.netM || !b?.netM) return null
    const scale = a.netM / a.shares
    return {
      coin: (b.spot-a.spot)*a.units*scale,
      units: (b.units-a.units)*b.spot*scale,
      reserves: (b.cash-a.cash)*scale,
      debt: (a.debt-b.debt)*scale,
      preferred: (a.prefs-b.prefs)*scale,
      dilution: (1-b.shares/a.shares)*b.net*a.netM,
      multiple: (b.netM-a.netM)*b.net,
    }
  }

  function history(firm,pairs) {
    const rows=pairs.map(([day,c,s]) => balance(firm,day,c,s))
    const current=rows.at(-1)
    const prior=rows.slice(-64,-1).map(b=>b?.netM).filter(finite)
    const percentile=current?.netM && prior.length>=20 ?
      prior.filter(v=>v<=current.netM).length/prior.length : null
    return {rows,current,percentile,count:prior.length,low:prior.length?Math.min(...prior):null,
      high:prior.length?Math.max(...prior):null}
  }

  function obligations(firm,b) {
    if (!b?.core || b.source!==firm.weeks.at(-1)) return null
    if (!firm.pref) return {annual:0,notes:[]}
    try {
      const result=research.credit(firm,{coinMove:0,haircut:0,cashShare:1,stock:b.stock,
        extra:0,cost:0,refi:0,refiRate:0,puts:true,reset:firm.rates.STRC || 0})
      return {annual:result.annual,notes:result.notes.filter(n=>!n.converted)}
    } catch { return null } // Credit engine rejects unreviewed terms.
  }

  function build(data) {
    const universe=tape.universe(data)
    const firms={...data['playbook.json'].firms,...data['weekly-seven.json'].firms}
    const feed=events.collect(data)
    const issuers=universe.map(({ticker,coin,pairs})=>{
      if (!tape.valid(pairs,0,pairs.length-1)) throw Error('Invalid closes for '+ticker)
      const firm=firms[ticker]
      const h=history(firm,pairs)
      const filings=feed.filter(e=>e.ticker===ticker)
      const full=filings.find(e=>e.last)
      const b=h.current
      return {ticker,coin,pairs,firm,h,b,filings,full,obligations:obligations(firm,b),
        name:data['fundamentals.json'].companies[ticker].name,
        filed:filings[0]?.filed,perShare:full?.change?.gross,price:pairs.at(-1)[2],
        priceDate:pairs.at(-1)[0],stale:pairs.at(-1)[0]!==data['trader-prices.json'].days.at(-1),
        gross:b?.grossM,net:b?.netM,rank:h.percentile,fit:tape.fit(pairs,pairs.length-1)}
    })
    function scan(sessions) {
      const moves=tape.scan(universe,sessions)
      // Returns are compared side by side, so they must all end on the panel's last session.
      return issuers.map((x,i)=>x.stale?{...x,date:x.priceDate,residual:null,beta:null,stockReturn:null,coinReturn:null,parts:null,
        reason:'Latest free price is from '+x.priceDate}:{...x,...moves[i],
        parts:bridge(x.h.rows[x.pairs.findIndex(p=>p[0]===moves[i].start)],x.b)})
    }
    // Every session has a coin price, including sessions with no stock price.
    const {coins,days}=data['trader-prices.json']
    const benchmark=(coin,sessions)=>{
      const s=coins[coin],end=s.length-1
      return {price:s[end][0],change:s[end][0]/s[end-sessions][0]-1}
    }
    return {issuers,feed,scan,benchmark,last:days.length-1}
  }
  const api={build,balance,bridge,history}
  if(node) module.exports=api
  else root.MarketModel=api
})(globalThis)
