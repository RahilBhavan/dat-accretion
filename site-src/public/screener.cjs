// Point DAT_SITE at the reviewed artifact, or use LIVE=1 after promotion.
const assert = require('node:assert/strict')
const {chromium} = require(process.env.DAT_PLAYWRIGHT || 'playwright')
const path = require('node:path')
const home = 'https://dat.rahilbhavan.com/'

;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM})
  try {
    for (const width of [1440,320,390,1100,1280]) {
      const page=await browser.newPage({viewport:{width,height:960},colorScheme:width===390?'dark':'light'})
      page.setDefaultTimeout(5000)
      page.on("response",r=>{if(r.status()>=400) console.log(r.status(),r.url())});page.on("pageerror",console.log);page.on("console",m=>{if(m.type()==="error")console.log(m.text())})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      if (!process.env.LIVE) await page.route('**/*',route=>{
        const url=new URL(route.request().url())
        if (url.origin+'/'!==home) return route.abort()
        let file=url.pathname.slice(1)
        if (file==='index.html'||(!file&&url.searchParams.has('issuer'))) file='sales.html'
        return route.fulfill({path:path.resolve(process.env.DAT_SITE,file||'market.html')})
      })
      await page.goto(home+'?ticker=BMNR')
      await page.waitForSelector('[data-active]')
      const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        document.querySelector('#matrix').scrollWidth<=document.querySelector('#matrix').clientWidth),String(width))
      await fits()
      assert.equal(await page.locator('#matrix tbody tr').count(),10)
      assert.match(await page.innerText('#company'),/BMNR/)
      const click=(selector,text)=>page.locator(selector).getByRole('button',{name:text,exact:true}).click()
      if (await page.isVisible('#columns')) for(const label of ['Valuation','Disclosures','Prices']){
        await click('#columns',label)
        await fits()
      }
      const plot=page.locator('#plot svg')
      const last=await page.getAttribute('#point-date','datetime')
      await plot.press('Home')
      assert.ok((await page.getAttribute('#point-date','datetime'))<last)
      assert.deepEqual(await page.locator('#reading em').allTextContents(),['0.00%','0.00%'])
      await plot.press('End')
      assert.equal(await page.getAttribute('#point-date','datetime'),last)
      assert.match(await plot.getAttribute('aria-valuetext'),/BMNR .*ETH /)
      if (width===1440) {
        for(const key of await page.locator('[data-sort]').evaluateAll(els=>els.map(e=>e.dataset.sort))){
          await page.click('[data-sort="'+key+'"]')
          assert.equal(await page.locator('[aria-sort]').count(),1)
        }
        for(const ticker of await page.locator('[data-ticker]').evaluateAll(els=>els.map(e=>e.dataset.ticker))){
          await page.click('[data-ticker="'+ticker+'"]')
          for (const view of ['Drivers','Funding','Hedge','Valuation']){
            await click('#views',view)
            assert.doesNotMatch(await page.innerText('#analysis'),/undefined|NaN|Infinity|\$\{/)
            assert.ok((await page.innerText('#detail')).length>40)
          }
        }
        await page.locator('[data-ticker]').first().press('ArrowDown')
        assert.ok(await page.locator('tbody tr').nth(1).evaluate(e=>e.hasAttribute('data-active')))
      }
      await click('#window','5 days')
      await click('#window','21 days')
      await click('#assets','ETH')
      await page.click('[data-ticker=BMNR]')
      await click('#views','Hedge')
      await page.fill('[name=shares]','0')
      assert.match(await page.innerText('#stress-output'),/nonzero/)
      await page.fill('[name=shares]','-25')
      await click('#views','Drivers')
      await click('#views','Hedge')
      assert.equal(await page.inputValue('[name=shares]'),'-25')
      assert.match(await page.innerText('#stress-output'),/Combined/)
      assert.ok(!page.url().includes('-25'))
      const download=page.waitForEvent('download')
      await page.click('#export')
      const lines=require('node:fs').readFileSync(await (await download).path(),'utf8').trim().split('\n').slice(1)
      assert.equal(lines.length,await page.locator('tbody tr').count())
      assert.ok(lines.every(line=>line.split(',')[1]==='ETH' && line.split(',')[4]==='21'))
      await page.locator('#feed summary').first().click()
      assert.match(await page.locator('#feed details[open] a').first().getAttribute('href'),/^https:\/\/www.sec.gov\//)
      await fits()
      await page.click('#related a:first-child')
      await page.waitForSelector('.risk-legs')
      assert.equal(await page.inputValue('#symbol'),'BMNR')
      await page.goto(home+'?issuer=BMNR')
      assert.equal(await page.inputValue('#issuer'),'BMNR')
      if (await page.isVisible('.dat-menu')) await page.click('.dat-menu')
      await page.click('#dat-links details:has([data-screener]) summary')
      await page.click('[data-screener]')
      await page.waitForSelector('[data-active]')
      assert.match(await page.innerText('#company'),/BMNR/)
      assert.deepEqual(errors,[])
      console.log('Screener and linked dashboards passed at',width)
      await page.close()
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
