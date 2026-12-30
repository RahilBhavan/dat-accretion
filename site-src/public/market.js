// DAT Research. All visible metrics come from the staged release inputs.
;(() => {
  'use strict'
  const $=id=>document.getElementById(id)
  const esc=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
  const archive='/weekly/'
  const finite=Number.isFinite
  const n=(x,d=2)=>finite(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—'
  const usd=x=>finite(x)?(x<0?'−':'')+'$'+n(Math.abs(x),Math.abs(x)<1?4:2):'—'
  const large=x=>finite(x)?(Math.abs(x)>=1e9?'$'+n(x/1e9,2)+'B':Math.abs(x)>=1e6?'$'+n(x/1e6,2)+'M':'$'+n(x,0)):'—'
  const mult=x=>finite(x)?n(x)+'×':'—'
  const signed=(x,suffix='%',digits=2)=>finite(x)?`<em class="${x>0?'up':x<0?'down':''}">${x>0?'+':x<0?'−':''}${n(Math.abs(x)*100,digits)}${suffix}</em>`:'—'
  const date=(s,year=false)=>s?new Date(s+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:year?'numeric':undefined,timeZone:'UTC'}):'—'
  const source=(url,label='SEC filing')=>url?.startsWith('https://www.sec.gov/Archives/')?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:'Source unavailable'
  const list=rows=>'<dl>'+rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')+'</dl>'
  const choices=(id,items,value,fn)=>{
    const box=$(id)
    box.innerHTML=items.map(([v,l])=>`<button aria-pressed="${v===value}">${esc(l)}</button>`).join('')
    Array.from(box.children).forEach((el,i)=>el.onclick=()=>{
      fn(items[i][0])
      box.children[i]?.focus({preventScroll:true})
    })
  }
  const params=new URLSearchParams(location.search)
  const columns=[['ticker','Stock'],['spark','21d'],['price','Close'],['stockReturn','Stock Δ'],['coinReturn','Coin Δ'],['residual','Gap'],['gross','Gross ×'],['net','Net ×'],['rank','Rank'],['perShare','Coin/sh Δ'],['end','Balance'],['filed','Filed']]
  const names={issue_common:'Common issuance',buyback_common:'Common repurchase',issue_pref:'Preferred issuance',retire_pref:'Preferred retirement',est_issuance:'Estimated issuance'}
  let model,data,rows,selected,sort='ticker',direction=1,asset='All',ticker=params.get('ticker')||'MSTR'
  let sessions=[1,5,21].includes(+params.get('days'))?+params.get('days'):1
  const tabs=[['value','Valuation'],['drivers','Drivers'],['risk','Hedge'],['fund','Funding']]
  let tab=tabs.some(([k])=>k===params.get('panel'))?params.get('panel'):'value'
  let own=false,limit=8,chartDays=[21,63,179].includes(+params.get('range'))?+params.get('range'):21
  if (['BTC','ETH','SOL'].includes(params.get('asset'))) asset=params.get('asset')
  if (columns.some(([id])=>id!=='spark'&&id===params.get('sort'))) {
    sort=params.get('sort')
    direction=params.get('order')==='desc'?-1:1
  }
  const assumptions={shares:'100',equity:'-10',token:'-5',ratio:'100'}
  function sync(){
    const url=new URL(location.href)
    url.searchParams.set('ticker',ticker)
    url.searchParams.set('days',sessions)
    url.searchParams.set('panel',tab)
    for(const [name,value] of Object.entries({asset:asset==='All'?null:asset,range:chartDays===21?null:chartDays,sort,order:direction===1?'asc':'desc'})){
      if(value===null)url.searchParams.delete(name)
      else url.searchParams.set(name,value)
    }
    try{history.replaceState(null,'',url)}catch{}
  }
  function spark(r){
    const series=r.pairs.slice(-22).map(row=>row[2])
    const lo=Math.min(...series),span=Math.max(...series)-lo||1
    const path=series.map((v,i)=>(i?'L':'M')+n(i*72/(series.length-1),1)+' '+n(21-19*(v-lo)/span,1)).join('')
    return `<svg viewBox="0 0 72 24" width="100%" height="23" role="img" aria-label="21 sessions from ${usd(series[0])} to ${usd(series.at(-1))}"><path d="${path}" stroke="var(--accent)" stroke-width="1.6" fill="none"/></svg>`
  }
  function cells(x){
    return [`<button data-ticker="${x.ticker}" aria-pressed="${x.ticker===ticker}" title="${esc(x.name)}">${x.ticker}${!x.firm.weeks?'†':x.ticker==='BMNR'?'≈':''}<small>${x.coin}</small></button>`,
      spark(x),usd(x.price),signed(x.stockReturn),signed(x.coinReturn),signed(x.residual,' pp'),
      mult(x.gross),mult(x.net),finite(x.rank)?`<div class="rank" title="${x.h.count} prior closes"><span><i style="width:${100*x.rank}%"></i></span>${n(100*x.rank,0)}%</div>`:'—',
      signed(x.perShare),date(x.end),date(x.filed)]
  }
  function table(){
    const previous=$('matrix').scrollLeft
    rows.sort((a,b)=>{
      const x=a[sort],y=b[sort]
      if(x==null||y==null)return (x==null)-(y==null)
      return (typeof x==='string'?x.localeCompare(y):x-y)*direction || a.ticker.localeCompare(b.ticker)
    })
    $('matrix').innerHTML=`<table aria-label="Treasury stocks, ${sessions} session returns"><thead><tr>${columns.map(([k,l])=>
      `<th scope="col" class="${k}" ${sort===k?'aria-sort="'+(direction===1?'ascending':'descending')+'"':''}>${k==='spark'?l:`<button data-sort="${k}">${l}${sort===k?(direction===1?' ↑':' ↓'):''}</button>`}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(x=>`<tr ${x.ticker===ticker?'data-active':''}>${cells(x).map((v,i)=>i?`<td class="${columns[i][0]}">${v}</td>`:`<th scope="row">${v}</th>`).join('')}</tr>`).join('')}</tbody></table>`
    $('matrix').scrollLeft=previous
    $('matrix').onkeydown=e=>{
      if(!e.target.dataset.ticker || !['ArrowUp','ArrowDown'].includes(e.key))return
      e.preventDefault()
      const idx=rows.findIndex(x=>x.ticker===e.target.dataset.ticker)
      const next=rows[idx+(e.key==='ArrowUp'?-1:1)]
      if(next){
        select(next.ticker)
        $('matrix').querySelector('[data-active] button').focus()
      }
    }
    $('matrix').querySelectorAll('[data-sort]').forEach(btn=>btn.onclick=()=>{
      const k=btn.dataset.sort
      direction=sort===k?-direction:k==='ticker'?1:-1
      sort=k
      sync()
      table()
      $('matrix').querySelector('[data-sort="'+sort+'"]').focus({preventScroll:true})
    })
    $('matrix').querySelectorAll('tbody tr').forEach((tr,i)=>tr.onclick=()=>select(rows[i].ticker,true))
  }
  function select(id,move=false){
    selected=rows.find(x=>x.ticker===id)||rows[0]
    ticker=selected.ticker
    sync()
    table()
    panel()
    feed()
    if(move){
      if(small.matches){$('analysis').scrollIntoView({block:'start'});$('analysis').focus({preventScroll:true})}
      else $('matrix').querySelector('[data-active] button').focus({preventScroll:true})
    }
  }
  function refresh(){
    rows=model.scan(sessions).filter(x=>asset==='All'||asset===x.coin).map(x=>({...x,end:x.b?.end}))
    choices('assets',['All','BTC','ETH','SOL'].map(v=>[v,v==='All'?'All stocks':v]),asset,v=>{asset=v;limit=8;refresh()})
    choices('window',[[1,'1 day'],[5,'5 days'],[21,'21 days']],sessions,v=>{sessions=v;refresh()})
    $('benchmarks').innerHTML=['BTC','ETH','SOL'].map(c=>{
      const x=model.issuers.find(v=>v.coin===c)
      const p=x?.pairs
      if (!p?.length) return ''
      const prior=p.at(-1-sessions)?.[1]
      return `<span><b>${c}</b> <strong>${usd(p.at(-1)[1])}</strong> ${signed(prior?p.at(-1)[1]/prior-1:null)}</span>`
    }).join('')
    select(ticker)
  }
  function plot(){
    const x=selected,p=x.pairs.slice(-chartDays-1)
    const values=k=>p.map(r=>100*(r[k]/p[0][k]-1))
    const a=values(2),b=values(1),lo=Math.floor(Math.min(...a,...b)),hi=Math.ceil(Math.max(...a,...b))||1
    const xp=i=>46+i*272/(p.length-1),yp=v=>10+108*(hi-v)/(hi-lo)
    const d=v=>v.map((q,i)=>(i?'L':'M')+xp(i).toFixed(1)+' '+yp(q).toFixed(1)).join('')
    // Keep the zero baseline and add evenly spaced, whole percentage ticks.
    const magnitude=10**Math.floor(Math.log10((hi-lo)/4))
    const step=Math.max(1,magnitude*[1,2,2.5,5,10].find(k=>k*magnitude>=(hi-lo)/4))
    const ticks=[]
    for(let i=Math.ceil(lo/step);i<=Math.floor(hi/step);i++) ticks.push(i*step)
    $('plot').innerHTML=`<div class="plot-key"><time id="point-date"></time><select id="length" aria-label="Chart range">${[...new Set([21,63,179].map(days=>Math.min(days,x.pairs.length-1)))].map(days=>
        `<option value="${days}" ${days===p.length-1?'selected':''}>${days} sessions</option>`).join('')}</select></div>
      <svg viewBox="0 0 326 141" tabindex="0" role="slider" aria-label="Stock and coin returns from ${p[0][0]}, use left and right arrows" aria-valuemin="0" aria-valuemax="${p.length-1}">
      ${ticks.map(v=>`<path d="M46 ${yp(v)}H318" stroke="var(--${v?'line':'mid'})"/><text x="41" y="${yp(v)+4}" fill="currentColor" text-anchor="end">${v}%</text>`).join('')}
      <defs><linearGradient id="return-wash" x2="0" y2="1">
        <stop stop-color="var(--accent)" stop-opacity=".23"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".01"/>
      </linearGradient></defs>
      <path d="${d(a)}L318 118H46Z" fill="url(#return-wash)"/>
      <path d="${d(b)}" stroke="var(--bronze)" stroke-width="1.7" stroke-dasharray="4 3" fill="none"/>
      <path d="${d(a)}" stroke="var(--accent)" stroke-linejoin="round" stroke-width="2.2" fill="none"/>
      <text x="46" y="136" fill="currentColor">${date(p[0][0])}</text><text x="318" y="136" text-anchor="end" fill="currentColor">${date(p.at(-1)[0])}</text>
      <g id="pointer"></g></svg><output id="reading"></output>`
    const svg=$('plot').querySelector('svg')
    let index
    function read(i){
      index=Math.min(p.length-1,Math.max(0,i))
      const pos=xp(index)
      $('pointer').innerHTML=`<path d="M${pos} 8v112" stroke="var(--signal)" stroke-dasharray="2 3"/><circle cx="${pos}" cy="${yp(a[index])}" r="4" stroke="var(--field)" stroke-width="1.5" fill="var(--accent)"/><circle cx="${pos}" cy="${yp(b[index])}" r="4" stroke="var(--field)" stroke-width="1.5" fill="var(--bronze)"/>`
      $('point-date').dateTime=p[index][0]
      $('point-date').textContent=date(p[index][0],true)
      $('reading').innerHTML=`<span>${ticker} ${signed(a[index]/100)}</span> <span>${x.coin} ${signed(b[index]/100)}</span>`
      svg.setAttribute('aria-valuenow',index)
      svg.setAttribute('aria-valuetext',$('point-date').textContent+', '+$('reading').textContent)
    }
    read(p.length-1)
    svg.onpointerdown=svg.onpointermove=e=>{
      const v=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse())
      read(Math.round((v.x-46)*(p.length-1)/272))
    }
    svg.onpointerleave=e=>{if(e.pointerType==='mouse' && document.activeElement!==svg)read(p.length-1)}
    svg.onkeydown=e=>{
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        e.preventDefault()
        read(e.key==='Home'?0:e.key==='End'?p.length-1:index+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1))
      }
    }
    $('length').onchange=e=>{
      chartDays=Number(e.target.value)
      sync()
      plot()
      $('length').focus({preventScroll:true})
    }
  }
  function panel(){
    const x=selected
    $('company').innerHTML=`<div class="company-head"><h2>${ticker}<small>${esc(x.name)}</small></h2>${small.matches?'<a href="#board">Stocks ↑</a>':''}</div>
      <p><span class="quote">${usd(x.price)}</span>${signed(x.stockReturn)} <small>· ${sessions} session${sessions===1?'':'s'}</small></p>`
    plot()
    detail()
    $('related').innerHTML=`<a href="${archive}trader.html?ticker=${ticker}#risk">Position risk ↗</a>
      <a href="${archive}fundamentals.html?view=report&amp;ticker=${ticker}">Issuer report ↗</a>
      <a href="${archive}capital/firms/${ticker}.html">Investors ↗</a>
      ${x.firm.weeks?`<a href="${archive}index.html?firm=${ticker}">Weekly trades ↗</a>`:''}`
    $('analysis').scrollTop=0
    const screener=document.querySelector('[data-screener]')
    if (screener) screener.href=location.href
  }
  function detail(){
    choices('views',tabs,tab,v=>{tab=v;sync();detail()})
    const x=selected,b=x.b,box=$('detail')
    const note=b?`<p>${b.core?(ticker==='BMNR'?'Estimated diluted shares. Reserves include securities.':'Modeled diluted shares.'):'Basic shares · partial treasury.'} Balance ${date(b.end,true)} · ${source(b.source.url,'Filed '+date(b.source.filed))}.</p>`:'<p>No dated balance for this close.</p>'
    if(tab==='risk'){
      box.innerHTML=`<h3>Hypothetical position</h3><div class="shocks">${[['shares','Signed shares'],['ratio','Beta hedged (%)'],['equity',ticker+' move (%)'],['token',x.coin+' move (%)']].map(([key,label])=>`<label>${label}<input type="number" step="any" name="${key}" value="${esc(assumptions[key])}"></label>`).join('')}</div><div id="stress-output" aria-live="polite"></div><p>Negative shares model a short. Assumes a fixed coin hedge and zero costs. Full replay and costs are in Position risk.</p>`
      function stress(){
        const {shares,ratio,equity,token}=Object.fromEntries(Object.entries(assumptions).map(([k,v])=>[k,v===''?NaN:Number(v)]))
        for(const el of box.querySelectorAll('input')){
          const value=Number(el.value)
          const invalid=!el.value||!finite(value)||(el.name==='shares'?(!Number.isInteger(value)||value===0):el.name==='ratio'?value<0:value<=-100)
          el.setAttribute('aria-invalid',String(invalid))
          if(invalid)el.setAttribute('aria-describedby','stress-output')
          else el.removeAttribute('aria-describedby')
        }
        const p={shares,ratio:ratio*x.fit?.beta/100,bps:0,budget:1,stock:x.price,spot:x.pairs.at(-1)[1],date:x.date}
        const r=ratio>=0?TraderModel.stress(p,p.stock*(1+equity/100),p.spot*(1+token/100)):null
        $('stress-output').innerHTML=r?list([['63-session beta',mult(x.fit.beta)],['Hedge ('+x.coin+')',n(r.units,6)],['Stock P&L',usd(r.equity)],['Hedge P&L',usd(r.hedge)],['Combined P&L',usd(r.pnl)],['Break-even stock price',r.flat>0?usd(r.flat):'No positive price']]):'<p>Use nonzero whole shares, a nonnegative hedge and moves above −100%. A valid beta is required.</p>'
      }
      for(const el of box.querySelectorAll('input'))el.oninput=()=>{assumptions[el.name]=el.value;stress()}
      stress()
      return
    }
    if(!b){box.innerHTML=note;return}
    if(tab==='value'){
      box.innerHTML=list([['Gross coin value / share',usd(b.gross)],['Reserves & other / share',usd(b.cash/b.shares)],['Debt & preferred / share',usd((b.debt+b.prefs)/b.shares)],['Net backing / share',usd(b.net)],['Net multiple',mult(b.netM)],['Premium to backing',b.netM?signed(b.netM-1):'Unavailable'],['Prior range · '+x.h.count+' closes',mult(x.h.low)+' – '+mult(x.h.high)],['Coin exposure¹',b.net>0?mult(b.gross/b.net):'—']])+note+
        `<p>¹ Gross coin value divided by net backing. Stock beta is ${mult(x.fit?.beta)} over 63 sessions.</p>`+
        (b.core?'':`<p>${esc(x.firm.scope.replace(' The broader issuer series below is separate.',''))}</p>`)+
        (x.filed>b.source.filed?'<p>Newer partial disclosures are excluded from this balance.</p>':'')
    }else if(tab==='drivers'){
      const labels=['Coin price','Holdings','Reserves & other','Debt','Preferred claims','Share count','Multiple change']
      const v=Object.values(x.parts||{}),max=Math.max(...v.map(Math.abs),.000001)
      box.innerHTML=`<h3>${date(x.start)} to ${date(x.date)} · per share</h3>`+
        (v.length?list([...v.map((q,i)=>[labels[i],`<div class="impact"><span><i style="${q<0?'right':'left'}:50%;width:${50*Math.abs(q)/max}%"></i></span><em>${q>0?'+':''}${usd(q)}</em></div>`]),['Stock change',usd(x.stockEnd-x.stockStart)]])+
         '<p>First reprice opening holdings, then update quantities, reserves, claims and shares at the opening multiple. The remaining change reflects repricing, including effects outside the model. Figures round independently.</p>':
         '<p>A bridge requires positive backing at both closes. No decomposition is available.</p>')+note+
        '<p>Filing dates can include after-hours releases. Changes in diluted shares include conversions and exercises.</p>'
    }else{
      const o=x.obligations,noteDue=o?.notes[0]
      box.innerHTML=list([['Debt claims',large(b.debt)],['Preferred claims',large(b.prefs)],['Reserves & other',large(b.cash)],['Common break-even',b.net>0?usd(b.net):'—'],
        ...(x.firm.pref&&b.netM?[[x.firm.pref+' rotation threshold',usd(100*b.netM)]]:[]),
        ['Annual dividends & coupons',o && (!x.firm.rate_until||x.date<=x.firm.rate_until)?large(o.annual):'Unavailable'],
        ...(noteDue?[['Next holder put',date(noteDue.put,true)],['Principal subject to put',large(noteDue.face)]]:[])])+note+
        `<p>Common break-even assumes zero fees and unchanged claims. ${x.firm.pref?'At $100 face, the rotation adds net coins per share '+(ticker==='MSTR'?'below':'above')+' the preferred threshold before fees and carry.':''} ${noteDue?'Holder puts are optional.':''}</p>`+
        (x.firm.rate_note?`<p>${esc(x.firm.rate_note.replace('Convertible note interest is not included.', 'The annual total above includes modeled convertible coupons.'))} ${source(x.firm.rate_url,'Terms')}</p>`:'<p>No complete payment schedule for this issuer. Check the latest filing for changes.</p>')
    }
  }
  function feed(){
    choices('coverage',[[false,asset==='All'?'All stocks':asset],[true,ticker]],own,v=>{own=v;limit=8;feed()})
    const visible=model.feed.filter(e=>own?e.ticker===ticker:asset==='All'||e.coin===asset)
    $('feed').innerHTML=visible.slice(0,limit).map(e=>{
      const c=e.change
      const deals=e.decisions.map(d=>esc(names[d.action]||d.action)+' '+esc(d.ticker)+' '+large(d.usd))
      const title=deals.length?deals.join(' · '):e.last?`${esc(e.coin)} held ${n(e.last.units,0)} · ${n(e.last.shares,0)} shares`:esc(e.updates[0].label)
      const update=u=>[e.last||e.updates.length>1?esc(u.label):'',finite(u.debtChange)?'Debt change '+large(u.debtChange):'',
        finite(u.sharesChange)?'Change in share equivalents '+n(u.sharesChange,0):'',
        finite(u.debt)?'Debt '+large(u.debt):'',finite(u.shares)?n(u.shares,0)+' shares':'',
        finite(u.units)?n(u.units,0)+' '+esc(e.coin):''].filter(Boolean).join(' · ')
      return `<details class="feed-item"><summary><span class="feed-day">${date(e.filed)}</span><b>${e.ticker}</b><span class="feed-copy">${title}</span>${finite(c?.gross)?signed(c.gross,'% / sh'):(e.last?'<small>First balance</small>':'<small>Partial</small>')}</summary>
        ${e.last?`<p>${date(e.last.end,true)} · ${e.ledger?(e.ticker==='BMNR'?'Estimated diluted':'Modeled diluted'):'Basic'} shares. ${e.coin} held ${signed(c.units)} · Shares ${signed(c.shares)} · Gross ${e.coin}/share ${signed(c.gross)}${finite(c.net)?' · Net '+e.coin+'/share '+signed(c.net):''}</p>`:''}
        ${e.updates.map(update).filter(Boolean).map(text=>`<p>${text}</p>`).join('')}
        ${e.parts?`<p>Net change in basis points of opening net ${e.coin}/share · Coin price ${n(e.parts.price,1)} · Financing and coin trades ${n(e.parts.financing,1)} · Carry ${n(e.parts.carry,1)} · Conversions ${n(e.parts.conversions,1)} · Residual ${n(e.parts.residual,1)}</p>`:''}
        <p><button data-open="${e.ticker}">Analyze ${e.ticker}</button> · ${source(e.url,'SEC filing · '+date(e.filed,true))} · <a href="${archive}trader.html?ticker=${e.ticker}#events">Filing history</a></p></details>`
    }).join('')
    if(!visible.length)$('feed').innerHTML='<p>No filings in this selection. Try another stock or asset.</p>'
    $('older').hidden=limit>=visible.length
    $('feed').querySelectorAll('[data-open]').forEach(btn=>btn.onclick=()=>select(btn.dataset.open,true))
  }
  function download(){
    const csv=['ticker,coin,close_date,stock_usd,window_sessions,stock_return,coin_return,gap_decimal,gross_multiple,net_multiple,net_rank_fraction,prior_count,gross_coin_per_share_change,balance_end,latest_filing,basis',
      ...rows.map(x=>[x.ticker,x.coin,x.date,x.price,sessions,x.stockReturn,x.coinReturn,x.residual,x.gross,x.net,x.rank,x.h.count,x.perShare,x.end,x.filed,x.b?.core?(x.ticker==='BMNR'?'estimated diluted':'modeled diluted'):'basic subset'].join(','))]
    const a=document.createElement('a')
    a.download='dat-screener-'+selected.date+'.csv'
    a.href=URL.createObjectURL(new Blob([csv.join('\r\n')],{type:'text/csv'}));a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  const small=matchMedia('(max-width:1100px)')
  function layout(){
    const el=$('analysis')
    if(small.matches)$('compact').append(el)
    else $('workspace').append(el)
    if(selected)panel()
  }
  async function init(){
    function columnMode(v){
      $('matrix').dataset.mode=v
      $('matrix').scrollLeft=0
      choices('columns',[['moves','Prices'],['value','Valuation'],['files','Disclosures']],v,columnMode)
    }
    columnMode('moves')
    const block=$('dashboard-data')
    data=block?JSON.parse(block.textContent):Object.fromEntries(await Promise.all(['playbook.json','fundamentals.json','trader-prices.json','weekly-seven.json'].map(async key=>[key,await (await fetch(key)).json()])))
    model=MarketModel.build(data)
    const day=data['trader-prices.json'].days.at(-1)
    const age=Math.floor((Date.now()-Date.parse(day))/86400000)
    $('asof').textContent='US close · '+date(day,true)+(age>3?' · '+age+' days old':'')
    $('prices').href=archive+'trader-prices.json'
    $('export').onclick=download
    $('older').onclick=()=>{
      const firstNew=limit
      const opened=[...$('feed').children].map(el=>el.open)
      limit+=12
      feed()
      opened.forEach((state,i)=>{$('feed').children[i].open=state})
      $('feed').children[firstNew]?.querySelector('summary')?.focus()
    }
    const definitions=$('definitions'),explain=$('explain')
    explain.setAttribute('aria-controls','definitions')
    explain.setAttribute('aria-expanded',String(definitions.open))
    definitions.ontoggle=()=>explain.setAttribute('aria-expanded',String(definitions.open))
    explain.onclick=()=>{definitions.open=!definitions.open}
    small.addEventListener('change',layout)
    layout()
    refresh()
    $('workspace').hidden=false
  }
  init().catch(e=>{$('asof').textContent='Market snapshot unavailable. Check the weekly filings or try again.';console.error(e)})
})()
