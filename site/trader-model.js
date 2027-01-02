// Frozen quantities throughout a two-leg scenario. All stock and coin marks in USD.
(function (root) {
  'use strict'
  const node = typeof module !== 'undefined' && module.exports
  const play = node ? require('./playbook-model.js') : root.PlaybookModel
  const positive = n => Number.isFinite(n) && n > 0
  function valid(p) {
    return p && Number.isSafeInteger(p.shares) && p.shares !== 0 && positive(p.stock) &&
      positive(p.spot) && Number.isFinite(p.ratio) && positive(p.budget) &&
      Number.isFinite(p.bps) && p.bps >= 0 && /^\d{4}-\d\d-\d\d$/.test(p.date)
  }
  function stress(p, stock, spot) {
    if (!valid(p) || !positive(stock) || !positive(spot)) return null
    const units = -p.shares * p.stock * p.ratio / p.spot
    const equity = p.shares * (stock - p.stock)
    const hedge = units * (spot - p.spot)
    const cost = Math.abs(p.shares * p.stock * p.ratio) * p.bps / 10000
    const pnl = equity + hedge - cost
    const flat = p.stock + (cost - hedge) / p.shares
    const limit = flat - p.budget / p.shares
    if (![units, equity, hedge, cost, pnl, flat, limit].every(Number.isFinite)) return null
    return {units, equity, hedge, cost, pnl, flat, limit, breached: pnl < -p.budget}
  }

  // Use one disclosed balance for both marks. Never use a filing after the paired date.
  function backing(data, ticker, date, stock, spot) {
    if (!positive(stock) || !positive(spot)) return null
    const firm = data['playbook.json'].firms[ticker]
    const peer = data['weekly-seven.json'].firms[ticker]
    const b = (firm?.weeks ?? peer?.balances ?? []).filter(x => x.filed && x.filed <= date)
      .sort((a,b) => a.filed.localeCompare(b.filed) ||
        (a.week_end ?? a.end).localeCompare(b.week_end ?? b.end)).at(-1)
    if (!b) return null
    const value = firm ? play.net({...b, s: stock, p: spot}, firm).n * spot :
      (b.units * spot + b.cash + b.other - b.debt - b.claims) / b.shares
    if (!Number.isFinite(value)) return null
    return {value, multiple: value > 0 ? stock / value : null, end: b.week_end ?? b.end,
      filed: b.filed, url: b.url, scope: peer?.scope, core: !!firm}
  }
  // Apply exactly the same date intervals to every frozen position. Only dates on which every saved stock has a price
  // count, so a gap lengthens the interval for all of them together. Intervals over a week are dropped.
  function portfolio(items, saved) {
    if (!items.length || items.some(x => !valid(saved[x.ticker]))) return []
    const days = items.map(x => new Set(x.pairs.map(row => row[0])))
    const calendar = [...days[0]].filter(day => days.every(set => set.has(day))).sort()
    const legs = items.map(({ticker,pairs})=>({ticker, p:saved[ticker], byDay:new Map(pairs.map(row=>[row[0],row]))}))
    const rows = []
    for (let i=1; i<calendar.length; ++i) {
      const start = calendar[i-1], end = calendar[i]
      if (Date.parse(end) - Date.parse(start) > 7 * 86400000) continue
      const parts = []
      for (const {ticker,p,byDay} of legs) {
        const a = byDay.get(start), b = byDay.get(end)
        if (!a || !b || ![a[1],a[2],b[1],b[2]].every(positive)) break
        const result = stress(p, p.stock*(b[2]/a[2]), p.spot*(b[1]/a[1]))
        if (!result) break
        parts.push({ticker, ...result})
      }
      if (parts.length !== items.length) continue
      const total = key => parts.reduce((sum,x)=>sum+x[key],0)
      rows.push({start,end,parts,pnl:total('pnl'),equity:total('equity')})
    }
    return rows.slice(-63)
  }

  const api = {valid, stress, backing, portfolio}
  if (node) module.exports = api
  else root.TraderModel = api
})(globalThis)
