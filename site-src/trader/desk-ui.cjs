// Offline integration smoke test. DAT_SITE is the parent of the staged weekly folder.
const assert = require('node:assert/strict')
const {chromium} = require(process.env.DAT_PLAYWRIGHT || 'playwright-core')
const {resolve} = require('node:path')
const {pathToFileURL} = require('node:url')
const {readFileSync} = require('node:fs')

;(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM})
  try {
    for (const width of [1440,375,320,1400]) {
      const page = await browser.newPage({viewport:{width,height:900},offline:true})
      const errors = []
      page.on('pageerror',e=>errors.push(e.message))
      page.on('request',req=>{if (req.url().startsWith('http')) errors.push(req.url())})
      page.setDefaultTimeout(6000)
      const base = pathToFileURL(resolve(process.env.DAT_SITE,'weekly/trader.html')).href
      await page.goto(base+'?ticker=BMNR')
      await page.waitForSelector('#risk .risk-legs')
      assert.equal(await page.inputValue('#symbol'),'BMNR')
      if (width===375) await page.click('#theme')
      const fits = async () => {
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        assert.doesNotMatch(await page.innerText('main'),/undefined|NaN|Infinity/)
        assert.deepEqual(errors,[])
      }
      for (const ticker of await page.locator('#symbol option').allTextContents()) {
        await page.selectOption('#symbol',ticker)
        assert.match(await page.innerText('#risk'),new RegExp(ticker))
        assert.equal(await page.locator('#grid button').count(),15)
        assert.ok((await page.innerText('#backing')).includes('filed'))
        await fits()
      }
      await page.selectOption('#symbol','MSTR')
      if (process.env.QA) {
        await page.evaluate(()=>window.scrollTo(0,0))
        await page.screenshot({path:resolve(process.env.QA,width+'.png'),fullPage:true})
      }
      await page.fill('[name=budget]','')
      assert.equal(await page.locator('#pin').isDisabled(),true)
      assert.equal(await page.locator('#grid button').count(),0)
      await page.fill('[name=budget]','300')
      await page.selectOption('[name=side]','short')
      await page.fill('[name=shares]','78')
      await page.selectOption('[name=mode]','custom')
      await page.fill('[name=custom]','0.75')
      await page.fill('[name=bps]','5')
      await page.click('#repeat')
      assert.ok(await page.evaluate(()=>{
        const tape=document.querySelector('#tape').dataset
        const usd=JSON.parse(document.querySelector('#dashboard-data').textContent)['trader-prices.json'].stocks.MSTR.at(-1)
        return Math.abs(document.querySelector('#stock-mark').exact/usd-1-Number(tape.stockReturn))<1e-10
      }))
      await page.locator('#grid button').first().click()
      assert.match(await page.innerText('#answer'),/−?(-20|−20)\.0%/)
      await page.fill('#stock-mark','0')
      assert.match(await page.innerText('#answer'),/positive prices/)
      await page.click('#reset-marks')
      await page.click('#pin')
      const [download]=await Promise.all([page.waitForEvent('download'),page.click('[data-csv]')])
      assert.equal(readFileSync(await download.path(),'utf8').trim().split('\n').length,64)
      await page.selectOption('#symbol','BMNR')
      await page.click('[data-reset]')
      await page.click('#pin')
      await page.reload()
      await page.waitForSelector('#joint select')
      assert.equal(await page.locator('#joint option').count(),63)
      await page.selectOption('#joint select','1')
      await page.click('#positions a[href="#risk"]')
      assert.equal(await page.inputValue('#symbol'),'MSTR')
      assert.equal(await page.inputValue('[name=shares]'),'78')
      assert.equal(await page.inputValue('[name=side]'),'short')
      assert.equal(await page.inputValue('[name=custom]'),'0.75')
      await page.click('[aria-label="Remove MSTR"]')
      assert.equal(await page.locator('#joint select').count(),0)
      await page.evaluate(()=>localStorage.setItem('dat.paper.v1','[]'))
      await page.click('#pin')
      assert.equal(await page.locator('.tr-saved').count(),1)
      await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error('Blocked')}})
      await page.click('#pin')
      assert.match(await page.innerText('#save-status'),/unavailable/)
      await fits()
      await page.close()
      console.log('Offline position and saved book passed at '+width+'px')
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
