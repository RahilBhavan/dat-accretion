// Public MSTR explorer. Synthetic options and local imports only.
'use strict';
customElements.define('mstr-surface', class extends HTMLElement {
 connectedCallback() {
  if(this.shadowRoot)return
  const scope=this.attachShadow({mode:'open'})
  scope.innerHTML="<style>\n*{box-sizing:border-box}\n:host{color-scheme:dark;--bg:#101319;--ink:#f3f6fc;--muted:#a4afc1;--line:#2a303b;--panel:#1b202a;--active:#323b4b;--blue:#90bcff;--gain:#48d9ac;--loss:#ff838c}\n:host(.light){color-scheme:light;--bg:#fff;--ink:#191f30;--muted:#51596b;--line:#dce0e8;--panel:#f3f5f9;--active:#fff;--blue:#3059ae;--gain:#007859;--loss:#bd3348}\n:host{margin:0;background:var(--bg);color:var(--ink);font:14px 'IBM Plex Sans',Arial,sans-serif;font-variant-numeric:tabular-nums}\nmain{max-width:1350px;margin:auto;padding:0 4vw 24px}\nheader,nav,.group,.row,.legend{display:flex;align-items:center;gap:14px}\nheader{height:77px;border-bottom:1px solid var(--line)}\nh1,h2{font-size:19px;letter-spacing:-.55px;margin:0;font-weight:600}\nheader b{border-left:1px solid var(--line);padding-left:22px;margin-left:8px;font-size:17px}\nsmall,.legend,dt,.axis,.date,.note{font-size:12px;color:var(--muted)}\nbutton,select{font:inherit;font-weight:500;cursor:pointer;border:0;color:var(--muted);background:transparent;border-radius:7px;padding:9px 13px}\nbutton:hover,select:hover{color:var(--ink);background:var(--panel)}\n:focus-visible{outline:2px solid var(--blue);outline-offset:2px}\n#info{margin-left:auto;font-size:13px;display:flex;align-items:center;gap:6px}\n#theme{font-size:22px;padding:4px 8px;color:var(--ink)}\nnav{margin:20px 0;gap:10px}\n.group{gap:2px;padding:3px;border-radius:10px;background:var(--panel)}\n[aria-pressed=true]{background:var(--active)!important;color:var(--ink);box-shadow:0 1px 4px #0002}\n#side{margin-left:auto}\nselect{border:1px solid var(--line);color:var(--ink);background:var(--bg)}\n.row{justify-content:space-between}\n.legend{gap:8px}\n#ramp{width:106px;height:9px;border-radius:2px}\n#scroll{overflow:auto;padding:5px 0 10px;scrollbar-width:thin}\n#grid{display:grid;grid-template-columns:76px repeat(var(--count),1fr);gap:3px;min-width:calc(76px + var(--count) * 24px);position:relative;isolation:isolate}\n.axis,.date{text-align:center;align-content:center}\n.axis{height:32px}\n.date{position:sticky;left:0;z-index:4;background:var(--bg);text-align:left;box-shadow:3px 0 var(--bg)}\n.cell{height:clamp(22px,1.8vw,26px);padding:0;border-radius:4px;position:relative}\n.cell:hover,.cell:focus-visible{outline:2px solid var(--ink);outline-offset:-1px;z-index:2}\n.cell.picked,.cell.sold{box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--ink);z-index:2}\n.cell.sold{outline:2px dashed var(--ink);outline-offset:2px;box-shadow:0 0 0 2px var(--bg)}\n.picked:after,.sold:after{content:'';position:absolute;inset:50% auto auto 50%;transform:translate(-50%,-50%);width:6px;height:6px;border-radius:50%;background:white;box-shadow:0 0 3px #123}\n.sold:after{width:10px;height:2px}\n.mark{color:var(--blue);font-weight:bold}\n#spot{position:absolute;top:30px;bottom:0;border-left:1px dashed var(--ink);pointer-events:none;z-index:1}\n#spot:before{content:'';position:absolute;top:-4px;left:-5px;border:5px solid transparent;border-top-color:var(--ink)}\nsection{margin-top:15px;border-top:1px solid var(--line);padding:22px 0;display:grid;grid-template-columns:minmax(0,1.9fr) minmax(320px,1fr);gap:32px}\naside{border-left:1px solid var(--line);padding-left:30px}\ndl{display:grid;grid-template-columns:repeat(3,1fr);gap:19px 8px;margin:18px 0 0}\ndd{margin:5px 0 0;font-size:17px}\n#chart{display:block;width:100%;height:163px;touch-action:pan-y}\n#tip{position:fixed;pointer-events:none;background:var(--ink);color:var(--bg);padding:9px 12px;border-radius:7px;font-size:13px;z-index:10;box-shadow:0 4px 18px #0003}\ndialog{background:var(--bg);color:var(--ink);max-width:min(440px,92vw);border:1px solid var(--line);border-radius:16px;padding:26px;line-height:1.6}\ndialog::backdrop{background:#0008}\ndialog button{background:var(--panel);color:var(--ink)}\n@media(max-width:850px){\nsection{grid-template-columns:1fr;gap:15px}aside{border:0;padding:0}nav{flex-wrap:wrap}#side{margin-left:0}#modes{margin-right:auto}header{gap:7px}header b{margin:0;padding-left:10px}h1{font-size:16px}\n}\n@media(max-width:640px){\nheader{height:60px}h1{display:none}header b{border:0;padding:0}#info{padding:5px}nav{margin:14px 0}#modes{width:100%}#modes button{flex:1;white-space:nowrap}button,select{padding:8px;font-size:13px}\n#grid{min-width:calc(62px + var(--count) * 32px);grid-template-columns:62px repeat(var(--count),1fr)}.cell{height:27px}\n#ramp{width:52px}.legend{gap:4px}.row{gap:6px;flex-wrap:wrap}#metric{font-size:12px}section{margin-top:5px;padding-top:14px}h2{font-size:17px}\n}\n\n#source{margin-left:auto;font-size:13px;max-width:45%}\n#info{margin:0;padding:5px;font-size:18px}\n#grid{user-select:none}\n.cell{touch-action:pan-x pan-y;transition:background-color .32s ease}\n@media(pointer:coarse){#grid.vertical .cell{touch-action:pan-y}}\n.cell.preview{outline:2px solid var(--blue);outline-offset:1px}\n.cell:disabled{background:var(--panel);cursor:default;outline:0;opacity:.58}\nbutton:disabled{opacity:.5;cursor:default}\n@media(prefers-reduced-motion:reduce){.cell{transition:none}}\n#guide{margin-top:7px;line-height:1.5}\n#compare{background:var(--panel);color:var(--blue);white-space:nowrap}\n#timeline{display:flex;align-items:center;gap:12px;margin:18px 0 0}\ninput[type=range]{min-width:70px;flex:1;accent-color:var(--blue)}\noutput{color:var(--blue);font-size:13px}\n#comparison{display:grid;grid-template-columns:1fr 1fr;gap:20px;border-top:1px solid var(--line);padding:18px 0}\n#comparison[hidden],#short[hidden]{display:none}\n#comparison article{min-width:0;line-height:1.55}\n#comparison dl{margin-top:10px}\n#comparison strong{color:var(--blue)}\n#comparison article+article strong{color:var(--ink)}\n#legendNote{line-height:1.5}\n#notice{color:var(--loss);margin:8px 0}\n#notice:empty{display:none}\n#quote{font-size:12px;color:var(--muted);margin:14px 0 0}\n#guide small{flex:1}\n#short{padding:6px}\n#scroll{padding-bottom:5px}\n#chart{overflow:visible}\n#grid .cell:focus-visible{outline:2px solid var(--ink);outline-offset:-2px}\n@media(max-width:850px){#grid{min-width:calc(62px + var(--count) * 20px)}.cell{height:20px}#comparison dl{grid-template-columns:1fr 1fr}#comparison dd{font-size:14px}}\n@media(max-width:640px){#grid{min-width:calc(62px + var(--count) * 31px)}.cell{height:26px}header{gap:4px}header svg{width:21px}#source{max-width:40%;font-size:12px;padding:7px 2px}#theme{padding:3px}#guide small{font-size:11px}#short{max-width:120px}#comparison{gap:10px}#comparison dl{grid-template-columns:1fr}#timeline{gap:6px}#legendNote{font-size:11px}}\n#btc{border-top:1px solid var(--line);padding:15px 0}\n#btc label{display:flex;align-items:center;gap:12px;flex-wrap:wrap}\n#btc input{accent-color:#ef922d}\n#btc small{display:block;line-height:1.5;margin-top:7px}\n#shockValue{min-width:65px;color:var(--ink)}\n#result{font-weight:600}\n#reset{padding:5px 8px;background:var(--panel);font-size:12px}\n@media(max-width:640px){#btc label{gap:8px}#btc input{min-width:80px}#result{flex-basis:75%}}\n\n    :host{display:block;background:var(--surface);color:var(--ink);font-family:var(--font-body);border:1px solid var(--line);border-radius:12px;margin:18px 0}\n    main{padding:0 clamp(10px,2vw,24px) 12px;max-width:none}\n    #theme{display:none}\n    header{height:60px}\n    @media(max-width:640px){header h2{display:none}}\n    #transfer{color:var(--blue);background:var(--panel);margin-top:8px}\n    #transfer:disabled{display:none}\n    </style>\n<main>\n<header><svg width=\"30\" height=\"32\" viewBox=\"0 0 30 32\" aria-hidden=\"true\"><path fill=\"#ae500f\" d=\"M0 21l15-8 15 8-15 8z\"/><path fill=\"#f88c22\" d=\"M0 16l15-8 15 8-15 8z\"/><path fill=\"#ffcd85\" d=\"M0 11l15-8 15 8-15 8z\"/></svg><h2>Strategy Inc.</h2><b>MSTR</b><span id=\"price\"></span>\n<select id=\"source\" aria-label=\"Chain data source\"><option value=\"demo\">Synthetic demo</option><option value=\"file\">Import JSON\u2026</option></select>\n<input hidden type=\"file\" id=\"file\" accept=\".json\"><button id=\"info\" aria-label=\"Data and model details\">\u24d8</button><button id=\"theme\" aria-label=\"Toggle light and dark mode\">\u263c</button></header>\n<div id=\"notice\" role=\"alert\"></div>\n<nav aria-label=\"Surface controls\">\n<div class=\"group\" id=\"modes\"><button>Today</button><button>Change</button><button>Rich or cheap</button></div>\n<div class=\"group\" id=\"side\"><button>Calls</button><button>Puts</button></div>\n<select id=\"strategy\" aria-label=\"Strategy\"><option>Single leg</option><option>Vertical</option></select>\n<select id=\"short\" hidden aria-label=\"Sell strike\"></select>\n</nav>\n<div class=\"row\"><span id=\"metric\"></span><div class=\"legend\"><span id=\"low\"></span><div id=\"ramp\"></div><span id=\"high\"></span></div></div>\n<div id=\"scroll\"><div id=\"grid\" role=\"group\" aria-label=\"Option chain. Arrow keys to inspect, Enter to select.\"></div></div>\n<div class=\"row\" id=\"guide\"><small id=\"legendNote\"></small><button id=\"compare\">\uff0b Pin to compare</button></div>\n<section>\n<div><div class=\"row\"><h2 id=\"trade\" aria-live=\"polite\"></h2><small id=\"expiry\"></small></div>\n<svg id=\"chart\" role=\"img\" aria-label=\"Profit or loss per contract\"></svg>\n<div class=\"row note\"><span id=\"caption\"></span><span id=\"be\"></span></div>\n<label id=\"timeline\"><small>Today</small><input type=\"range\" id=\"time\" min=\"0\" aria-label=\"Days elapsed\"><output id=\"remaining\"></output></label></div>\n<aside><div class=\"row\"><strong>Position details</strong><small id=\"units\"></small></div><dl id=\"stats\"></dl><p id=\"quote\"></p><button id=\"transfer\">Use in short-call model \u2193</button></aside>\n</section>\n<div id=\"btc\"><label><strong>BTC move</strong><output id=\"shockValue\"></output><input type=\"range\" id=\"shock\" min=\"-10000\" max=\"10000\" step=\"500\" value=\"0\" aria-label=\"Assumed Bitcoin price change in US dollars\"><span id=\"result\"></span><button type=\"button\" id=\"reset\">Reset</button></label>\n<small>Synthetic scenario \u00b7 855,000 BTC \u00f7 459.45M diluted shares on Dec 27. Assumes each $1,000 BTC move passes through as $1.86 per MSTR share.</small></div>\n<div id=\"comparison\" hidden></div>\n</main>\n<div id=\"tip\" hidden></div>\n<dialog id=\"about\"><h2>Data and pricing</h2><p id=\"provenance\"></p><p>Strategy\u2019s December 27 holdings come from 8-K 0001193125-26-509243. The project estimates 459,447,578 diluted shares. The scenario holds all other claims, shares and the dollar premium to asset value constant. It does not predict MSTR\u2019s market response. Only available on the synthetic December 29 scenario.</p><p>Today shows annualized IV. Change needs prior-day IV. Rich or cheap measures IV against the median for that expiry in this window, in percentage points. Colors saturate at the scale limits. Blank cells lack a usable quote.</p><p>Drag from buy to sell on one row, or select Vertical and choose a sell strike. Entry uses the bid/ask midpoint. Synthetic mode uses modeled entry prices and a generated reference smile. The slider models P/L with constant IV, European Black\u2013Scholes, zero rates and dividends. It can differ from market midpoints. At expiry only intrinsic value remains.</p><p>Greeks are for the initial position, per share. Theta is daily, vega per IV point. The long leg\u2019s implied move is spot \u00d7 IV \u00d7 \u221a(days / 365). No fees or early exercise. A pinned position uses the same elapsed days, capped at its expiry.</p><form method=\"dialog\"><button>Close</button></form></dialog>\n"
  const host=this
  const document={
    getElementById:id=>scope.getElementById(id),
    createElement:type=>window.document.createElement(type),
    elementFromPoint:(x,y)=>scope.elementFromPoint(x,y),
    documentElement:this
  }
  const $=id=>document.getElementById(id),grid=$('grid'),tip=$('tip'),chart=$('chart')
const demoDates=['2026-12-31','2027-01-08','2027-01-15','2027-01-22','2027-01-29','2027-02-19','2027-03-19','2027-04-16','2027-06-18','2027-09-17','2027-12-17','2028-01-21']
const date=(r,full=false)=>new Date(dates[r]).toLocaleDateString('en-US',{month:'short',day:'numeric',year:full?'numeric':undefined,timeZone:'UTC'})
function synthetic(j,i){
 const x=(strike(i)-62)/20,t=days(j)/365
 const base=85+10*Math.exp(-6*t)+(14*x*x-4*x)/(1+4*t)
 const bump=(a,b,w,h)=>Math.exp(-(((i-a)/w)**2+((j-b)/h)**2))
 const rich=9*bump(26,3,6,2)-6*bump(11,6,5,3)+7*bump(6,8,4,2)+2*Math.sin(i*.54+j*.65)
 const change=4*bump(13,2,7,3)+3*bump(32,8,5,4)-2*bump(23,5,6,4)+.7*Math.sin(i*.45-j)
 return [base+rich/(1+6*t),change,rich/(1+6*t)]
}
const pdf=x=>Math.exp(-x*x/2)/Math.sqrt(2*Math.PI)
function normal(x){
 const t=1/(1+.2316419*Math.abs(x))
 const p=pdf(x)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))))
 return x<0?p:1-p
}
function palette(){
 return [light?['#e8f2ff','#a6d2ff','#5899f7','#235ed1','#13347a']:['#1c2d49','#244e88','#347de1','#69aaff','#b8ddff'],
 light?['#674391','#cdb5e8','#f4f1ed','#ffbb57','#cb5700']:['#9772d5','#59446f','#342e2c','#bc5c22','#ffce66'],
 light?['#097a88','#82d7da','#eff3f6','#c6adfa','#6336ab']:['#5de2d8','#216f78','#263242','#7052b8','#d4a9ff']][mode]
}
function color(v){
 const [a,b]=scales[mode],p=palette(),x=Math.min(3.999,Math.max(0,4*(v-a)/(b-a))),n=Math.floor(x)
 return 'color-mix(in srgb,'+p[n]+' '+100*(1-x+n)+'%,'+p[n+1]+')'
}
function pop(x,y,msg){
 tip.textContent=msg;tip.hidden=false
 tip.style.left=Math.max(5,Math.min(innerWidth-tip.offsetWidth-5,x-tip.offsetWidth/2))+'px'
 tip.style.top=(y>55?y-tip.offsetHeight-10:y+32)+'px'
}
const hide=()=>tip.hidden=true
addEventListener('scroll',hide,true)
function alignLabels(){
 const edge=grid.firstElementChild.getBoundingClientRect().right+3
 const right=$('scroll').getBoundingClientRect().right
 for(const label of grid.querySelectorAll('.axis')){
  const box=label.getBoundingClientRect()
  label.style.visibility=box.left<edge-.5||box.right>right+.5?'hidden':'visible'
 }
}
$('scroll').addEventListener('scroll',alignLabels)

let data,dates,strikes,spot,rows,mode=0,sign=1,r,c,second=null,light=false,pinned,current,drag
const days=j=>(Date.parse(dates[j])-Date.parse(data?.asof||'2026-12-29'))/86400000
const strike=i=>strikes[i],money=x=>'$'+x.toFixed(2),signed=x=>(x<0?'−':'+')+money(Math.abs(x))
const key=(day,k,s)=>[day,k,s].join('/')
const quote=(j,i,s=sign)=>rows.get(key(dates[j],strike(i),s))
const available=(j,i)=>i!=null&&i>=0&&i<strikes.length&&j>=0&&j<dates.length&&(!data||!!quote(j,i))
const validDate=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&isFinite(Date.parse(x))&&new Date(x).toISOString().startsWith(x)
function validate(d){
 if(d.symbol!=='MSTR'||!validDate(d.asof)||!(d.spot>0&&Number.isFinite(d.spot))||!Array.isArray(d.quotes)||!d.quotes.length||d.quotes.length>5000)throw Error('Invalid snapshot header or size.')
 const keys=new Set()
 for(const [day,k,side,v,bid,ask,prior] of d.quotes){
  const id=key(day,k,side)
  if(!validDate(day)||day<=d.asof||!['C','P'].includes(side)||![k,v,bid,ask].every(Number.isFinite)||k<=0||v<=0||bid<0||ask<bid||ask<=0||keys.has(id)||prior!=null&&!(Number.isFinite(prior)&&prior>0))throw Error('Invalid or duplicate option quote.')
  keys.add(id)
 }
 if(new Set(d.quotes.map(q=>q[1])).size>100||new Set(d.quotes.map(q=>q[0])).size>40)throw Error('Select at most 100 strikes and 40 expiries.')
}
function load(d){
 if(d)validate(d)
 data=d;spot=d?.spot||62;mode=0;pinned=null;second=null;drag=null
 rows=new Map((d?.quotes||[]).map(([day,k,side,iv,bid,ask,prior])=>[key(day,k,side==='C'?1:-1),{iv,bid,ask,prior}]))
 dates=d?[...new Set(d.quotes.map(q=>q[0]))].sort():demoDates
 strikes=d?[...new Set(d.quotes.map(q=>q[1]))].sort((a,b)=>a-b):Array.from({length:41},(_,i)=>42+i)

 $('btc').hidden=!!d
 $('shock').value=0
 sign=!d||d.quotes.some(q=>q[2]==='C')?1:-1
 r=d?Math.min(4,dates.length-1):5;c=d?nearest(spot+2):22
 $('time').removeAttribute('max')
 grid.style.setProperty('--count',strikes.length)
 $('price').textContent=money(spot)
 $('source').value=d?'imported':'demo'
 $('provenance').textContent=d?'Imported MSTR snapshot · '+d.asof+'. Source and timing supplied by the file owner.':'Synthetic MSTR scenario · December 29, 2026. Simulated quotes, change and reference smile at $62.'
 $('notice').textContent=''
 draw();center()
}
function nearest(k){
 return strikes.reduce((best,x,i)=>Math.abs(x-k)<Math.abs(strike(best)-k)?i:best,0)
}
function center(){
 $('scroll').scrollLeft=grid.children[c+1].offsetLeft-($('scroll').clientWidth+grid.firstElementChild.offsetWidth)/2
}
const scales=[[80,115],[-4,4],[-10,10]]
function values(j){
 const ivs=strikes.map((_,i)=>quote(j,i)?.iv).filter(Number.isFinite).sort((a,b)=>a-b)
 const m=ivs.length/2,median=(ivs[Math.floor(m)]+ivs[Math.ceil(m)-1])/2
 return strikes.map((_,i)=>{
  if(!data)return synthetic(j,i)[mode]
  const q=quote(j,i)
  return q&&[q.iv,q.prior==null?NaN:q.iv-q.prior,q.iv-median][mode]
 })
}
function cell(j,i){return grid.children[(j+1)*(strikes.length+1)+1+i]}
function draw(){
 hide()
 if(!available(r,c)){
  if(!strikes.some((_,i)=>available(r,i)))r=dates.findIndex((_,j)=>strikes.some((_,i)=>available(j,i)))
  c=options(r).sort((a,b)=>Math.abs(a-c)-Math.abs(b-c))[0]
 }
 if(second!==null&&(!available(r,second)||second===c))second=defaultSell()
 const change=!data||data.quotes.some(q=>q[6]!=null&&q[2]===(sign===1?'C':'P'))
 if(!change&&mode===1)mode=0
 $('metric').textContent=['Implied volatility','1-day IV change',data?'IV vs. expiry median':'IV vs. reference'][mode]
 $('low').textContent=['80%','−4 pp','Cheap −10 pp'][mode]
 $('high').textContent=['115%','+4 pp','+10 pp Rich'][mode]
 $('ramp').style.background='linear-gradient(90deg,'+palette()+')'
 for(const [id,index] of [['modes',mode],['side',sign===1?0:1]]){
  Array.from($(id).children).forEach((b,i)=>{
   b.setAttribute('aria-pressed',i===index)
   b.disabled=id==='modes'?i===1&&!change:!!data&&!data.quotes.some(q=>q[2]===(i?'P':'C'))
   b.title=b.disabled?(id==='modes'?'Import prior IV or use the synthetic demo':'No quotes'):''
   b.onclick=()=>{if(id==='modes')mode=i;else sign=i?-1:1;draw()}
  })
 }
 $('legendNote').textContent=(data?'Imported'+' · '+data.asof+' · ':'Synthetic · ')+(change?'':'No prior IV · ')+'Drag across a row to build a spread.'
 const old=grid.dataset.source===$('source').value ? Array.from(grid.querySelectorAll('.cell'),b=>b.style.backgroundColor) : []
 grid.dataset.source=$('source').value
 grid.innerHTML='<div class="date">Expiry</div>'
 for(const k of strikes)grid.insertAdjacentHTML('beforeend','<div class="axis"></div>')
 const transitions=[]
 dates.forEach((_,j)=>{
  grid.insertAdjacentHTML('beforeend','<div class="date">'+date(j)+(dates[j].slice(0,4)!==dates[0].slice(0,4)&&j&&dates[j-1].slice(0,4)!==dates[j].slice(0,4)?' ’'+dates[j].slice(2,4):'')+'</div>')
  values(j).forEach((v,i)=>{
   const b=document.createElement('button')
   b.className='cell';b.tabIndex=-1;b.dataset.i=i;b.dataset.j=j
   grid.append(b)
   if(!available(j,i)){b.disabled=true;b.setAttribute('aria-label','No quote');return}
   const msg=date(j)+' · $'+strike(i)+(sign===1?' call':' put')+' · '+(Number.isFinite(v)?(mode&&v>0?'+':'')+v.toFixed(2)+['% IV',' pp ΔIV',' pp vs. reference'][mode]:'No prior IV')
   const fill=Number.isFinite(v)?color(v):'var(--panel)'
   b.style.backgroundColor=old[j*strikes.length+i]||fill
   transitions.push(()=>b.style.backgroundColor=fill)
   b.setAttribute('aria-label',msg.replace(date(j),date(j,true)))
   const inspect=()=>{const a=b.getBoundingClientRect();pop(a.left+a.width/2,a.top,msg)}
   b.onpointerenter=e=>{if(!drag&&e.pointerType==='mouse')inspect()}
   b.onfocus=()=>{if(b.matches(':focus-visible'))inspect()}
   b.onblur=b.onpointerleave=hide
   b.onclick=e=>{if(!e.detail)choose(j,i)}
   b.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return
    hide();drag={j,i,id:e.pointerId};b.setPointerCapture(e.pointerId)
   }
   b.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.cell')
    if(!target||+target.dataset.j!==j||target.disabled)return
    const end=+target.dataset.i
    if(drag.end===end)return
    drag.end=end
    for(const el of grid.querySelectorAll('.preview'))el.classList.remove('preview')
    if(end!==i){
     b.classList.add('preview');target.classList.add('preview')
     pop(e.clientX,e.clientY,'Buy $'+strike(i)+' · Sell $'+strike(end))
    }else hide()
   }
   b.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.cell')
    cancel()
    if(target&&!target.disabled&&+target.dataset.j===j)choose(j,i,+target.dataset.i)
   }
   b.onpointercancel=cancel
   b.onkeydown=e=>{
    const d={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key]
    if(!d)return
    e.preventDefault()
    let y=j+d[0],x=i+d[1]
    while(y>=0&&y<dates.length&&x>=0&&x<strikes.length){
     if(available(y,x)){const next=cell(y,x);next.scrollIntoView({block:'nearest',inline:'center'});next.focus();break}
     y+=d[0];x+=d[1]
    }
   }
  })
 })
 grid.insertAdjacentHTML('beforeend','<div id="spot"></div>')
 update()
 transitions.forEach(f=>f())
}
function cancel(){drag=null;hide();grid.querySelectorAll('.preview').forEach(b=>b.classList.remove('preview'))}
function options(j){return strikes.map((_,i)=>i).filter(i=>available(j,i))}
function defaultSell(){
 const pool=options(r).filter(i=>i!==c)
 const score=i=>Math.abs(Math.abs(strike(i)-strike(c))-10)+((i-c)*sign<0?1000:0)
 return pool.sort((a,b)=>score(a)-score(b))[0]??null
}
function choose(j,i,end=i){
 const vertical=second!==null
 r=j;c=i;second=end!==i?end:vertical?defaultSell():null
 hide();update()
}
function model(x,k,v,t,s){
 if(!t)return [Math.max(0,s*(x-k))]
 const w=v*Math.sqrt(t),d=Math.log(x/k)/w+w/2,delta=s*normal(s*d)
 return [Math.max(0,x*delta-k*s*normal(s*(d-w))),delta,-x*pdf(d)*v/(2*Math.sqrt(t)*365),x*pdf(d)*Math.sqrt(t)/100,x*w]
}
function position(){
 const duration=days(r),legs=[c,...(second===null?[]:[second])].map((i,n)=>{
  const q=quote(r,i),k=strike(i),v=(q?.iv??synthetic(r,i)[0])/100
  const metrics=model(spot,k,v,duration/365,sign)
  if(q)metrics[0]=(q.bid+q.ask)/2
  return {k,v,q,metrics,weight:n?-1:1}
 })
 const [cost,delta,theta,vega]=legs[0].metrics.map((v,i)=>v-(legs[1]?.metrics[i]||0))
 const credit=second!==null&&(second-c)*sign<0
 const be=credit?strike(second)-sign*cost:strike(c)+sign*cost
 const valid=second===null||Math.abs(cost)<=Math.abs(strike(c)-strike(second))&&(credit?cost<=0:cost>=0)
 const title=legs.map(l=>'$'+l.k).join(' / ')+(sign===1?' call':' put')+(second===null?'':credit?' credit spread':' debit spread')
 return {title,expiry:date(r,true),duration,legs,sign,cost,delta,theta,vega,be:valid?be:null}
}
function pnl(p,x,elapsed){
 const t=Math.max(0,p.duration-elapsed)/365
 return 100*(p.legs.reduce((sum,l)=>sum+l.weight*model(x,l.k,l.v,t,p.sign)[0],0)-p.cost)
}
const stats=(labels,vals)=>labels.map((s,i)=>'<div><dt>'+s+'</dt><dd>'+vals[i]+'</dd></div>').join('')
function update(){
 grid.querySelectorAll('.picked,.sold,.mark').forEach(el=>{el.classList.remove('picked','sold','mark');el.removeAttribute('aria-current');el.tabIndex=-1})
 grid.classList.toggle("vertical",second!==null)
 const chosen=cell(r,c)
 chosen.classList.add('picked');chosen.tabIndex=0;chosen.setAttribute('aria-current','true')
 if(second!==null)cell(r,second).classList.add('sold')
 grid.children[(strikes.length+1)*(r+1)].classList.add('mark')
 grid.children[c+1].classList.add('mark')
 if(second!==null)grid.children[second+1].classList.add('mark')
 strikes.forEach((k,i)=>grid.children[i+1].textContent=strikes.length<=15||i===c||i===second||(!(i%2)&&Math.abs(i-c)>1&&(second===null||Math.abs(i-second)>1))?k:'')
 $('strategy').selectedIndex=+(second!==null)
 $('strategy').options[1].disabled=options(r).length<2
 $('short').hidden=second===null
 $('short').replaceChildren(...options(r).filter(i=>i!==c).map(i=>new Option('Sell $'+strike(i),i,false,i===second)))
 const p=current=position(),long=p.legs[0]
 $('transfer').disabled=sign!==1||second!==null
 $('trade').textContent=p.title
 $('expiry').textContent=p.expiry+' · '+p.duration+(p.duration===1?' day':' days')
 $('be').textContent=p.be===null?'Check spread quotes':'Expiry break-even '+money(p.be)
 $('units').textContent='Per share · '+(data?'entry':'synthetic')
 $('stats').innerHTML=stats([p.cost<0?'Credit':data?'Net mid':'Price','Long IV','Implied move','Delta','Theta / day','Vega'],[money(Math.abs(p.cost)),(long.v*100).toFixed(1)+'%','±'+money(long.metrics[4]),p.delta.toFixed(3),p.theta.toFixed(3),p.vega.toFixed(3)])
 $('quote').textContent=data?p.legs.map(({q},i)=>(i?'Sell':'Buy')+' bid / ask '+money(q.bid)+' / '+money(q.ask)).join(' · '):'Simulated entry · no bid/ask'
 const slider=$('time'),atEnd=!slider.hasAttribute('max')||slider.value===slider.max
 slider.max=p.duration
 if(atEnd)slider.value=p.duration
 plot()
}
function plot(){
 alignLabels()
 const i=nearest(spot),el=grid.children[i+1],neighbor=i+(strike(i)<spot?1:-1)
 const fraction=strike(neighbor)==null?0:(spot-strike(i))/(strike(neighbor)-strike(i))
 $('spot').hidden=spot<strikes[0]||spot>strikes.at(-1)
 $('spot').style.left=el.offsetLeft+el.offsetWidth/2+fraction*(neighbor-i)*(el.offsetWidth+3)+'px'
 const elapsed=+$('time').value,p=current,remaining=p.duration-elapsed
 $('remaining').textContent=remaining?remaining+'d left':'At expiry'
 $('time').setAttribute('aria-valuetext',elapsed+' days elapsed, '+remaining+' days left')
 $('caption').textContent=(remaining?'Modeled':'Expiry')+' P/L · '+(data?'100 shares':'synthetic × 100')
 $('compare').textContent=pinned?'× Clear comparison':'＋ Pin to compare'
 $('comparison').hidden=!pinned
 const shock=!data?+$('shock').value:0
 const scenario=spot+shock*855000/459447578
 $('shockValue').textContent=(shock<0?'−':shock>0?'+':'')+'$'+Math.abs(shock).toLocaleString('en-US')
 $('result').textContent='MSTR '+money(scenario)+' · P/L '+signed(pnl(p,scenario,elapsed))
 const positions=pinned?[pinned,p]:[p]
 if(pinned)$('comparison').innerHTML=positions.map((a,n)=>'<article><strong>'+(n?'Current':'Pinned · dashed')+'</strong><br>'+a.title+'<br><small>'+a.expiry+' · '+Math.max(0,a.duration-elapsed)+'d left</small><dl>'+stats([a.cost<0?'Credit':'Debit','Delta',shock?'Scenario P/L':'P/L at spot'],[money(Math.abs(a.cost)),a.delta.toFixed(3),signed(pnl(a,scenario,elapsed))])+'</dl></article>').join('')
 const strikesInView=positions.flatMap(a=>a.legs.map(l=>l.k).concat(a.be??spot)).concat(scenario)
 const w=chart.clientWidth,l=49,h=w-16,pad=spot*.075
 const lo=Math.max(.01,Math.min(spot*.86,Math.min(...strikesInView)-pad)),hi=Math.max(spot*1.14,Math.max(...strikesInView)+pad)
 const xs=[...strikesInView,...Array.from({length:121},(_,i)=>lo+(hi-lo)*i/120)].sort((a,b)=>a-b)
 const curves=positions.map(a=>xs.map(x=>pnl(a,x,elapsed)))
 const top=Math.max(50,...curves.flat()),bottom=Math.min(-50,...curves.flat())
 const X=x=>l+(x-lo)/(hi-lo)*(h-l),Y=y=>24+106*(top-y)/(top-bottom),zero=Y(0)
 const line=(x,y,u,v,col='line',extra='')=>'<path d="M'+x+' '+y+'L'+u+' '+v+'" stroke="var(--'+col+')" '+extra+'/>'
 const label=(x,y,t,anchor='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-size="11" fill="var(--muted)">'+t+'</text>'
 let svg=line(l,zero,h,zero,'muted')+label(l-6,zero+4,'$0','end')
 for(const y of [top,bottom])if(Math.abs(Y(y)-zero)>16)svg+=line(l,Y(y),h,Y(y))+label(l-6,Y(y)+4,(y<0?'−':'')+'$'+Math.round(Math.abs(y)),'end')
 const step=Math.max(1,Math.ceil((hi-lo)*48/(h-l)/5)*5)
 for(let x=Math.ceil(lo/step)*step;x<=hi;x+=step)svg+=label(X(x),153,'$'+x)
 const path=ys=>xs.map((x,i)=>(i?'L':'M')+X(x)+' '+Y(ys[i])).join('')
 const curve=path(curves.at(-1))
 for(const [col,y,height] of [['gain',0,zero],['loss',zero,140-zero]]){
  svg+='<clipPath id="'+col+'"><rect width="'+w+'" y="'+y+'" height="'+height+'"/></clipPath><g clip-path="url(#'+col+')"><path d="'+curve+' L'+h+' '+zero+' H'+l+'Z" fill="var(--'+col+')" opacity=".13"/><path d="'+curve+'" fill="none" stroke="var(--'+col+')" stroke-width="2.5"/></g>'
 }
 if(pinned)svg+='<path d="'+path(curves[0])+'" fill="none" stroke="var(--blue)" stroke-dasharray="5 4" stroke-width="2"/>'
 if(!remaining&&p.be!==null)svg+='<circle cx="'+X(p.be)+'" cy="'+zero+'" r="4" fill="var(--ink)"/>'
 chart.innerHTML=svg+line(X(spot),19,X(spot),136,'muted','stroke-dasharray="3 4"')+label(Math.max(l+35,Math.min(h-36,X(spot))),12,'Spot '+money(spot))
 if(shock)chart.innerHTML+=line(X(scenario),20,X(scenario),135,'muted','stroke-dasharray="2 3"')+'<circle cx="'+X(scenario)+'" cy="'+Y(pnl(p,scenario,elapsed))+'" r="5" fill="#ef922d" stroke="var(--bg)" stroke-width="1.5"/>'
 chart.setAttribute('aria-label',$('caption').textContent+', at spot '+signed(pnl(p,spot,elapsed)))
 chart.onpointermove=e=>{
  const x=lo+Math.max(0,Math.min(1,(e.clientX-chart.getBoundingClientRect().left-l)/(h-l)))*(hi-lo)
  pop(e.clientX,e.clientY,money(x)+' · P/L '+signed(pnl(p,x,elapsed))+(pinned?' · Pinned '+signed(pnl(pinned,x,elapsed)):''))
 }
 chart.onpointerleave=hide
}
$('compare').onclick=()=>{pinned=pinned?null:current;plot()}
$('shock').oninput=plot
$('reset').onclick=()=>{$('shock').value=0;plot()}
$('time').oninput=plot
$('strategy').onchange=e=>{second=e.target.selectedIndex?defaultSell():null;update()}
$('short').onchange=e=>{second=+e.target.value;update()}
$('theme').onclick=()=>{light=document.documentElement.classList.toggle('light');$('theme').textContent=light?'☾':'☼';draw()}
$('info').onclick=()=>$('about').showModal()
let imported
$('source').onchange=e=>{
 if(e.target.value==='file'){
  e.target.value=data?'imported':'demo'
  $('file').click()
 }else load(e.target.value==='demo'?null:imported)
}
$('file').onchange=async e=>{
 try{
  const file=e.target.files[0]
  if(!file)return
  if(file.size>2000000)throw Error('Maximum file size is 2 MB.')
  const d=JSON.parse(await file.text())
  validate(d)
  if(!imported)$('source').add(new Option('Imported','imported'))
  imported=d;load(d)
 }catch{$('notice').textContent='Could not load this MSTR snapshot. Check dates, strikes, IV and bid/ask in the JSON file.'}
 finally{e.target.value=''}
}
addEventListener('resize',plot)
load(null)

  const theme=()=>{
    const next=!window.document.documentElement.classList.contains('is-dark')
    if(next!==light){light=next;host.classList.toggle('light',light);draw()}
  }
  new MutationObserver(theme).observe(window.document.documentElement,{attributes:true,attributeFilter:['class']})
  theme()
  $('file').onclick=e=>{
    e.preventDefault()
    const dialog=window.document.getElementById('r-import')
    dialog.open=true
    window.document.getElementById('r-upload').click()
  }
  this.importSnapshot=d=>{
    validate(d)
    if(!imported)$('source').add(new Option('Imported','imported'))
    imported=d;load(d)
  }
  $('transfer').onclick=()=>this.dispatchEvent(new CustomEvent('select-call',{detail:{
    snapshot:data, synthetic:!data, strike:strike(c), premium:current.cost, days:current.duration,
    iv:current.legs[0].v*100, expiry:dates[r]
  }}))
 }
})
