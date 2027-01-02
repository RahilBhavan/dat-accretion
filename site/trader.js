// A scanner date controls only the scanner. Each ticket starts at the newest paired marks.
;(() => {
  'use strict'
  const $ = id => document.getElementById(id)
  const M = window.TraderModel
  const fmt = (x, n = 2) => x.toLocaleString('en-US', {minimumFractionDigits:n, maximumFractionDigits:n})
  const usd = (x, n = 2) => (x < 0 ? '−$' : '$') + fmt(Math.abs(x), n)
  const price = x => usd(x, x < 1 ? 4 : 2)
  const pct = x => (x > 0 ? '+' : '') + fmt(100*x, 1) + '%'
  const key = 'dat.paper.v1'
  const stock = $('stock-mark'), coin = $('coin-mark')
  let ctx, universe, data
  function position() {
    const p = TraderRisk.position()
    if (!p) return null
    const [date, spot, stock] = ctx.pairs.at(-1)
    return {...p, date, spot, stock}
  }
  function marks(s, c, draw = true) {
    // Keep exact source marks behind rounded display values, until the user edits.
    for (const [field,value] of [[stock,s],[coin,c]]) {
      field.value = value == null ? '' : Number(value.toFixed(value < 1 ? 6 : 4))
      field.exact = value
    }
    if (draw) update()
  }
  function showBacking(p,s,c) {
    const base = M.backing(data,ctx.ticker,p.date,p.stock,p.spot)
    const next = M.backing(data,ctx.ticker,p.date,s,c)
    const box = $('backing')
    if (!base || !next) {
      box.textContent = 'No usable balance filed by the paired close date.'
      return
    }
    const mult = b => b.multiple === null ? 'multiple unavailable' : fmt(b.multiple,3)+'×'
    box.innerHTML = `<h3>What happens to backing per share?</h3>
      <p>${price(base.value)} → <strong>${price(next.value)}</strong> at these marks.
      Stock price divided by backing moves from ${mult(base)} to ${mult(next)}.</p>
      <p>Balance at ${base.end}, filed <span></span>. ${base.core ?
      'Net treasury per diluted share. Conversion and option tests use each stock price.' :
      'Disclosed treasury subset per basic share.'} Holdings stay fixed. Same-day filings may arrive after the close.</p>`
    const citation = document.createElement('a')
    citation.textContent = base.filed
    if (base.url?.startsWith('https://www.sec.gov/')) citation.href = base.url
    box.querySelector('span').append(citation)
    const age = Math.round((Date.parse(p.date) - Date.parse(base.end))/86400000)
    if (age > 0) box.querySelector('p:last-of-type').prepend('Balance predates the price by '+age+(age === 1?' day. ':' days. '))
    if (base.scope) box.append(document.createTextNode(base.scope.replace(' The broader issuer series below is separate.', '')))
    if (ctx.ticker === 'BMNR') box.append(' Share counts can be estimated. Reserves include marketable securities.')
  }

  function grid(p) {
    const rows = [-.2,-.1,0,.1,.2], cols = [-.1,0,.1]
    const el = $('grid')
    el.innerHTML = `<h3>Stock move by ${ctx.coin} move</h3>
      <p class="tr-note">Hypothetical changes from the starting closes. Choose a dollar result to load both prices. * Loss exceeds ${usd(p.budget)}.</p>
      <div class="tr-scroll"><table aria-label="Hypothetical net profit or loss in dollars">
      <thead><tr><th scope="col">${ctx.ticker} ↓</th>${cols.map(v=>`<th scope="col">${ctx.coin} ${v*100}%</th>`).join('')}</tr></thead>
      <tbody>${rows.map(a=>`<tr><th scope="row">${a*100}%</th>${cols.map(b=>{
        const s = p.stock*(1+a), c = p.spot*(1+b)
        const r = M.stress(p,s,c)
        return `<td><button data-stock="${s}" data-coin="${c}" ${r.breached?'data-hit':''}
          aria-label="${ctx.ticker} ${a*100}%, ${ctx.coin} ${b*100}%, ${usd(r.pnl)}${r.breached?', over budget':''}">${usd(r.pnl)}${r.breached?'*':''}</button></td>`
      }).join('')}</tr>`).join('')}</tbody></table></div>`
    el.onclick = e => {
      const b = e.target.closest('[data-stock]')
      if (b) marks(+b.dataset.stock,+b.dataset.coin)
    }
  }
  function update(rebuild = false) {
    const p = position(), s = stock.exact ?? stock.valueAsNumber, c = coin.exact ?? coin.valueAsNumber
    $('pin').disabled = !p
    if (rebuild) {
      if (p) grid(p)
      else $('grid').replaceChildren()
    }
    for (const b of $('grid').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(+b.dataset.stock === s && +b.dataset.coin === c))
    const r = M.stress(p,s,c)
    if (!r) {
      $('answer').textContent = p ? 'Enter two positive prices within range.' : 'Check the position inputs above.'
      $('backing').replaceChildren()
      return
    }
    const level = x => x > 0 ? price(x) : 'no positive price'
    $('answer').innerHTML = `<strong>${usd(r.pnl)} net</strong> · ${r.breached?'Over':'Within'} loss budget
      <p>${ctx.ticker} ${pct(s/p.stock-1)} (${usd(r.equity)}) · ${ctx.coin} ${pct(c/p.spot-1)} (hedge ${usd(r.hedge)}) · Coin costs ${usd(r.cost)}</p>
      <p>At ${price(c)} per ${ctx.coin}, ${ctx.ticker} breaks even at ${level(r.flat)}.
      ${r.limit>0 ? `A ${usd(p.budget)} loss occurs at ${level(r.limit)}.` :
      p.shares>0?'No positive stock price exhausts this budget.':'Every positive stock price exceeds this loss budget.'}</p>`
    showBacking(p,s,c)
  }

  function saved() {
    try {
      const all = JSON.parse(localStorage.getItem(key))
      return all && typeof all === 'object' && !Array.isArray(all) ? all : {}
    } catch { return {} }
  }
  function store(ticker,p) {
    const all = saved()
    if (p) all[ticker] = p
    else delete all[ticker]
    try {
      localStorage.setItem(key, JSON.stringify(all))
      $('save-status').textContent = p ? ticker+' starting position saved on this device.' : ''
      review()
    } catch {
      const target = p ? $('save-status') : $('positions')
      target.append(document.createTextNode(' Browser storage unavailable. Change not saved.'))
    }
  }
  function joint(items,all) {
    const box = $('joint')
    box.replaceChildren()
    if (items.length < 2) {
      box.textContent = 'Save two or more stocks to stress the whole book on matching dates.'
      return
    }
    const rows = M.portfolio(items,all)
    if (!rows.length) {
      box.textContent = 'No common price intervals across the saved stocks.'
      return
    }
    const start = rows[0].start, end = rows.at(-1).end
    rows.sort((a,b)=>a.pnl-b.pnl)
    const worstStock = rows.reduce((a,b)=>a.equity<b.equity?a:b)
    box.innerHTML = `<h3>How did the positions move together?</h3>
      <p>Across ${rows.length} shared moves from ${start} through ${end}, the lowest combined result was
      <b>${usd(rows[0].pnl)} on ${rows[0].end}</b>. Without coin hedges the lowest was ${usd(worstStock.equity)} on ${worstStock.end}.</p>
      <label>Move, worst hedged result first<select>${rows.map((x,i)=>`<option value="${i}">${x.start} → ${x.end} · ${usd(x.pnl)}</option>`).join('')}</select></label>
      <output></output>
      <p class="tr-note">Hypothetical stress using each saved dollar amount, original hedge ratio and coin cost on each independent move. These fixed exposures can use later information. No compounding, borrow, dividends or financing. Coin marks match the stock close.</p>`
    const pick = box.querySelector('select')
    pick.onchange = () => {
      const r = rows[+pick.value]
      box.querySelector('output').innerHTML = `<b>${usd(r.pnl)} net</b> · ${usd(r.equity)} stocks alone
        <ul>${r.parts.map(x=>`<li>${x.ticker} <b>${usd(x.pnl)}</b> · stock ${usd(x.equity)}, hedge ${usd(x.hedge)}, cost ${usd(x.cost)}</li>`).join('')}</ul>`
    }
    pick.onchange()
  }

  function review() {
    const all = saved()
    const items = universe.filter(x=>M.valid(all[x.ticker]))
    $('book-link').textContent = 'Saved ('+items.length+')'
    $('positions').replaceChildren()
    joint(items,all)
    if (!items.length) $('positions').textContent = 'No saved positions yet. Use “Save starting position” under Stress test.'
    for (const {ticker,pairs,coin} of items) {
      const p = all[ticker], [date,c,s] = pairs.at(-1) || []
      const r = date > p.date ? M.stress(p,s,c) : null
      const row = document.createElement('div')
      row.className = 'tr-saved'
      row.innerHTML = `<a href="#risk">Load ${ticker} assumptions</a>
        <span>${p.shares} shares at ${price(p.stock)} · ${fmt(-p.shares*p.stock*p.ratio/p.spot,6)} ${coin} at ${price(p.spot)}
        <small>${p.date} · ${p.bps} bp coin cost · ${usd(p.budget)} budget</small></span>
        <strong>${r ? `${usd(r.pnl)} through ${date}${r.breached?' · Over budget':''}` : date === p.date ? 'Awaiting a later close' : 'No comparable newer data'}</strong>
        <button aria-label="Remove ${ticker}">Remove</button>`
      row.querySelector('a').onclick = () => {
        TraderRisk.restore(p)
        select(ticker)
      }
      row.querySelector('button').onclick = () => store(ticker,null)
      $('positions').append(row)
    }
  }

  function select(ticker) {
    const issuer = universe.find(x=>x.ticker===ticker) || universe[0]
    ctx = {...issuer, universe, data, select}
    $('symbol').value = ctx.ticker
    const url = new URL(location.href)
    url.searchParams.set('ticker',ctx.ticker)
    try { history.replaceState(null,'',url) } catch {}
    const i = ctx.pairs.length - 1
    const [day,c,s] = TraderTape.valid(ctx.pairs,i,i) ? ctx.pairs[i] : []
    $('reset-marks').disabled = !day
    $('stress-title').textContent = 'Test a price gap in '+ctx.ticker
    $('basis').textContent = day ? `Starting marks on ${day} · ${ctx.ticker} ${price(s)} · ${ctx.coin} ${price(c)}. Edit hypothetical exit prices below. The hedge stays fixed.` : 'Missing prices.'
    $('stock-name').textContent = ctx.ticker+' exit ($)'
    $('coin-name').textContent = ctx.coin+' exit ($)'
    $('reset-marks').onclick = () => marks(s,c)
    $('save-status').textContent = ''
    $('report').href = 'fundamentals.html?view=report&ticker='+ctx.ticker
    marks(s,c,false)
    TraderTape.render($('tape'),ctx)
    TraderRisk.render($('risk'),ctx)
    TraderEvents.render($('events'),ctx)
    review()
  }
  async function start() {
    const block = $('dashboard-data')
    data = block ? JSON.parse(block.textContent) : Object.fromEntries(await Promise.all(
      ['playbook.json','trader-prices.json','weekly-seven.json'].map(async name => {
        const response = await fetch(name)
        if (!response.ok) throw Error(name)
        return [name,await response.json()]
      })))
    universe = TraderTape.universe(data)
    for (const {ticker} of universe) $('symbol').add(new Option(ticker,ticker))
    $('symbol').onchange = e => select(e.target.value)
    stock.oninput = coin.oninput = e => {
      e.target.exact = null
      update()
    }
    $('tape').addEventListener('trader-window', () => {
      const {start,end,stockReturn,coinReturn} = $('tape').dataset
      const repeat = $('repeat')
      repeat.disabled = !start || !end || !ctx.pairs.length
      repeat.textContent = repeat.disabled ? 'Scanner move unavailable' : 'Repeat move from '+start+' to '+end
      repeat.onclick = () => {
        const [,c,s] = ctx.pairs.at(-1)
        marks(s*(1+Number(stockReturn)),c*(1+Number(coinReturn)))
      }
    })
    $('risk').addEventListener('position',()=>update(true))
    $('pin').onclick = ()=>store(ctx.ticker,position())
    window.addEventListener('storage',e=>{if (e.key===key) review()})
    select(new URLSearchParams(location.search).get('ticker'))
    const last = universe.map(x=>x.pairs.at(-1)?.[0]).filter(Boolean).sort()
    const iex = Object.values(data['trader-prices.json'].origin).some(codes => codes.endsWith('I'))
    $('status').textContent = `${iex ? 'Latest prices are last trades on IEX, not official closes' : 'SEC closing prices'} · ${last[0] === last.at(-1) ? 'Through '+last[0] : last[0]+' to '+last.at(-1)}. Select a ticker to check its filings and test a hedge at the latest close.`
    $('desk').hidden = false
    const asOf = Date.parse(last.at(-1))
    const age = Math.floor((Date.now() - asOf) / 86400000)
    if (age > 3) $('status').prepend('Snapshot is '+age+' calendar days old. ')
    const links = [...document.querySelectorAll('.tr-nav a')]
    function active() {
      const current = links.filter(a => $(a.hash.slice(1)).getBoundingClientRect().top <= 190).at(-1) || links[0]
      for (const link of links) {
        if (link === current) link.setAttribute('aria-current','location')
        else link.removeAttribute('aria-current')
      }
    }
    active()
    window.addEventListener('scroll',active,{passive:true})
    const target = $(location.hash.slice(1))
    if (target && target.tagName === 'SECTION') target.scrollIntoView()
  }
  start().catch(error=>{
    $('status').textContent = 'Could not load analysis. Open the staged dashboard or rebuild the price and filing files.'
    console.error(error)
  })
})()
