// Exercise the exact public artifact without a server or external requests.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {chromium} = require(process.env.DAT_PLAYWRIGHT || 'playwright')
const root = path.resolve(process.argv[2])
const home = 'https://dat.rahilbhavan.com/'
const files = fs.readdirSync(root, {recursive:true}).filter(f=>!f.startsWith('.'))
const html = files.filter(f=>f.endsWith('.html'))
const views = ['valuation','allocation','credit','preferred','markets','report'].map(v =>
  'weekly/'+(['credit','preferred','markets'].includes(v)?'playbook':'fundamentals')+'.html?view='+v)
const errors = new Set()
function fileFor(url){
  const u=new URL(url)
  if (u.origin+'/'!==home) return null
  const f=decodeURIComponent(u.pathname.slice(1))
  if(f==='index.html'||(!f&&['issuer','period','model'].some(k=>u.searchParams.has(k))))return 'sales.html'
  return f || 'market.html'
}
async function checkNavigation(p){
  const routes={
    Overview:['weekly/index.html','weekly/trader.html','weekly.html','results.html'],
    Companies:['','companies.html','weekly/fundamentals.html','history.html','weekly/capital/index.html'],
    Research:['weekly/filings/index.html','weekly/history.html','studies.html','ledger.html','weekly/rotation.html','weekly/cost-of-waiting.html'],
    Models:['models.html','weekly/deployment.html','credit.html'],
    Strategy:['weekly/playbook.html','weekly/financing.html','index.html'],
    Methodology:['methods.html','weekly/research.html','demo.html']
  }
  const menu=p.locator('.dat-menu')
  const sections=p.locator('#dat-links details')
  assert.deepEqual(await sections.locator('summary').allTextContents(),Object.keys(routes))
  assert.equal(await sections.locator('[aria-current]').textContent(),'Company directory')
  for(const width of [1440,1280,1100,1000,999,768,320,360]){
    await p.setViewportSize({width,height:640})
    // Let the breakpoint change close any previous menu before starting the next interaction.
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    assert.equal(await menu.isVisible(),width<1000)
    if(width<1000)await menu.click()
    for(const [i,paths] of Object.values(routes).entries()){
      const section=sections.nth(i)
      const summary=section.locator('summary')
      await summary.press('Enter')
      assert.equal(await p.locator('#dat-links details[open]').count(),1)
      const links=section.locator('a')
      assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(a=>a.href)),paths.map(f=>home+f))
      await p.keyboard.press('Tab')
      assert.ok(await links.first().evaluate(a=>a===document.activeElement))
      for(const link of await links.all()){
        await link.scrollIntoViewIfNeeded()
        assert.ok(await link.evaluate(a=>{
          const r=a.getBoundingClientRect()
          return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && r.top>=0 &&
            a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }),width+' clipped '+await link.textContent())
      }
    }
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('#dat-links details[open]').count(),0)
    assert.ok(await sections.last().locator('summary').evaluate(s=>s===document.activeElement))
    if(width<1000){
      await p.keyboard.press('Escape')
      assert.equal(await menu.getAttribute('aria-expanded'),'false')
      assert.ok(await menu.evaluate(m=>m===document.activeElement))
    }
  }
  await p.setViewportSize({width:360,height:900})
}
async function run(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM})
  try{
    const p=await browser.newPage({reducedMotion:'reduce'})
    p.setDefaultTimeout(4500)
    p.on('pageerror',e=>errors.add(p.url()+' '+e.message))
    p.on('console',m=>{if(m.type()==='error')errors.add(p.url()+' '+m.text().slice(0,150))})
    await p.route('**/*',route=>{
      const f=fileFor(route.request().url())
      if(!files.includes(f)){errors.add('Missing resource '+route.request().url());return route.abort()}
      return route.fulfill({path:path.join(root,f),headers:{'Content-Security-Policy':"connect-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"}})
    })
    for(const width of [1440,360]){
      await p.setViewportSize({width,height:900})
      await p.goto(home)
      await p.evaluate(w=>localStorage.setItem('theme',w===360?'dark':'light'),width)
      let reference
      for(const f of ['',...html,...views]){
        await p.goto(home+f)
        const result=await p.evaluate(async()=>{
          await document.fonts.ready
          const text=document.body.innerText
          const problems=[]
          const notes=document.querySelectorAll('.dat-education')
          if(notes.length!==1 || !notes[0].getClientRects().length ||
              !notes[0].innerText.includes('do not constitute investment advice'))problems.push('Missing or duplicate education notice')
          if(document.documentElement.scrollWidth>innerWidth)problems.push('Overflow '+document.documentElement.scrollWidth)
          if(!text.trim()||/\b(NaN|undefined|Infinity)\b|Loading closing prices|Could not load/.test(text))problems.push('Unexpected output')
          if(document.documentElement.dataset.view && !document.querySelector('.dat-brand'))problems.push('Missing navigation')
          if(location.search.includes('view=')&&document.querySelector('#study').innerText.length<100)problems.push('Missing study')
          const nav=document.querySelector('body>nav.dat-subnav')
          if(nav&&Math.abs(nav.getBoundingClientRect().x-document.querySelector('main').getBoundingClientRect().x)>1)problems.push('Misaligned model links')
          const measure=(node,props)=>props.map(k=>getComputedStyle(node)[k])
          let appearance
          if(location.pathname!=='/offline.html'){
            if(document.querySelectorAll('#dat-links [aria-current]').length!==1)problems.push('Expected one current navigation link')
            const bar=document.querySelector('body>header.dat-bar')
            const title=[...document.querySelectorAll('h1')].find(el=>el.getClientRects().length)
            if(!bar||!title||document.querySelectorAll('.dat-bar').length!==1)problems.push('Missing or duplicate header or title')
            else appearance={
              body:measure(document.body,['backgroundColor','color','fontFamily','fontSize']),
              bar:measure(bar,['backgroundColor','height','width']),
              title:measure(title,['fontFamily','fontWeight','fontSize','lineHeight','letterSpacing','color']),
              theme:document.documentElement.dataset.theme,
              assets:[...document.querySelectorAll('[src$="dat-shell.js"],[href$="dat-shell.css"],[href$="interface.css"]')].map(el=>el.src||el.href)
            }
          }
          return {appearance,problems,links:[...new Set([...document.links].map(a=>a.href.split('#')[0]))]}
        })
        if(!f)reference=result.appearance
        if(result.appearance)for(const key in reference){
          if(JSON.stringify(result.appearance[key])!==JSON.stringify(reference[key]))errors.add(width+' '+f+' '+key+' differs: '+JSON.stringify(result.appearance[key])+' expected '+JSON.stringify(reference[key]))
        }
        for(const err of result.problems)errors.add(width+' '+f+' '+err)
        for(const url of result.links){
          const target=fileFor(url)
          if(/\.github\.io\//i.test(url)||(target && !files.includes(target)&&target!=='weekly/'))errors.add(f+' → '+url)
        }
      }
      console.log(width,html.length,'documents and',views.length,'research views')
    }
    await p.goto(home+'weekly/fundamentals.html')
    const metrics=p.locator('button[data-view]')
    await metrics.nth(1).press('Enter')
    await p.locator('h1:visible').first().click()
    assert.equal(await metrics.nth(1).getAttribute('aria-pressed'),'true')
    assert.equal(await p.locator('html').getAttribute('aria-pressed'),null)
    await p.goto(home+'coverage/index.html')
    const table=p.locator('.table-scroll').first()
    await table.focus()
    await p.keyboard.press('ArrowRight')
    await p.waitForFunction(()=>document.querySelector('.table-scroll').scrollLeft>0)
    await p.goto(home)
    await p.selectOption("#length","63")
    assert.equal(await p.getAttribute("#plot svg","aria-valuemax"),"63")
    await p.click("#explain")
    await p.waitForSelector("#explain[aria-expanded=true]")
    await p.goto(home+'companies.html')
    const search=p.getByRole('searchbox')
    await search.fill('bmnr')
    assert.equal(await p.locator('.listing a:visible').count(),1)
    await search.fill('no-such-company')
    assert.match(await p.innerText('.company-filter'),/No match/)
    await search.fill('')
    await checkNavigation(p)
    await p.click('#theme')
    await p.goto(home+'weekly/index.html')
    assert.equal(await p.locator('html').getAttribute('data-theme'),'light')
    await p.goto(home+'coverage/funding-window.html')
    const results=await p.innerText('#results')
    await p.locator('#fields input').first().fill('50')
    assert.notEqual(await p.innerText('#results'),results)
    await p.goto(home+'demo.html')
    await p.click('#help')
    assert.equal(await p.isVisible('dialog'),true)
    await p.click('#close')
    await p.click('#theme')
    await p.goto(home+'reserves/web/index.html')
    assert.equal(await p.getAttribute('html','data-theme'),'dark')
    await p.click('#example')
    await p.waitForFunction(()=>document.querySelector('#result').innerText.length>70)
    assert.doesNotMatch(await p.innerText('#result'),/Could not fetch/)
    assert.deepEqual([...errors],[])
    console.log('Shared appearance, routing, menus, chart, directory, workbook, demo and verifier passed')
  }finally{await browser.close()}
}
run().catch(e=>{console.error([...errors].slice(0,20),e);process.exitCode=1})
