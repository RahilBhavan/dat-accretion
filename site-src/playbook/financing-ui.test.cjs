// Run against the staged GitHub Pages directory. No web server or external data needed.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.DAT_PLAYWRIGHT || 'playwright-core');
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'});
  try {
    for (const width of [1280,375,320]) {
      const page = await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',colorScheme:width===320?'dark':'light'});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => {if(m.type()==='error') errors.push(m.text());});
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if(url.origin !== 'https://weekly.test') return route.abort();
        return route.fulfill({path:path.join(process.argv[2],url.pathname)});
      });
      await page.goto('https://weekly.test/financing.html?firm=MSTR&from=2026-11-29&to=2026-12-27&price=49400');
      await page.waitForSelector('#comparison .reading');
      await page.evaluate(() => document.fonts.ready);
      assert.deepEqual(errors,[]);
      const fits = async () => assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), 'overflow '+width);
      await fits();
      assert.match(await page.innerText('#comparison'), /49,038/);
      assert.match(await page.innerText('#comparison'), /50,576/);
      assert.match(await page.innerText('#waterfall'), /-12,132/);
      assert.match(await page.innerText('#monitor'), /32.8%/);
      await page.check('#exclude');
      assert.match(await page.innerText('#waterfall'), /Excluding price/);
      await page.uncheck('#exclude');
      assert.equal(await page.locator('#history-results tbody tr').count(),6);
      if (process.argv[3]) {
        await page.screenshot({path:process.argv[3]+'/'+width+'.png'});
        await page.locator('#waterfall').screenshot({path:process.argv[3]+'/bars'+width+'.png'});
      }
      await page.click('#assumptions button');
      assert.equal(await page.locator('#paths tbody tr').count(),6);
      await fits();
      await page.fill('[name=other]','50000');
      assert.equal(await page.locator('#paths tbody tr').count(),0);
      await page.fill('#price','0');
      assert.equal(await page.isVisible('#comparison'),false);
      await page.fill('#price','60000');
      assert.match(await page.innerText('#comparison'),/-1,911/);
      await page.selectOption('#from','2026-12-06');
      await page.reload();
      await page.waitForSelector('#comparison .reading');
      assert.equal(await page.inputValue('#from'),'2026-12-06');
      for (const ticker of ['BMNR','SBET']) {
        await page.selectOption('#firm',ticker);
        assert.equal(await page.isVisible('#policies'),false);
        assert.match(await page.innerText('#period'),/µETH/);
        await fits();
      }
      await page.locator('#bridge summary').press('Enter');
      assert.ok(await page.isVisible('#weekly'));
      assert.deepEqual(errors,[]);
      await page.goto('https://weekly.test/index.html');
      await page.waitForSelector('#trace-plot svg');
      await page.locator('a[href="financing.html#dilution"]').first().click();
      await page.waitForSelector('#debt-result strong');
      assert.match(await page.innerText('#debt-result'), /10.64%/);
      assert.match(await page.innerText('#policy-table'), /121,315/);
      await page.locator('#repayments summary').click();
      assert.match(await page.innerText('#cash-calendar'), /1,870.0M/);
      await fits();
      if(process.argv[3]){
        await page.locator('#dilution').evaluate(el=>el.scrollIntoView({behavior:'instant'}));
        await page.screenshot({path:process.argv[3]+'/entry'+width+'.png'});
        await page.locator('#dilution').screenshot({path:process.argv[3]+'/funding'+width+'.png'});
        await page.locator('#staking').screenshot({path:process.argv[3]+'/staking'+width+'.png'});
      }
      await page.selectOption('#path-limit','0');
      assert.match(await page.innerText('#debt-result'),/Unfunded amount/);
      assert.match(await page.innerText('#policy-table'),/Gap/);
      await page.selectOption('#path-roll','50');
      await page.selectOption('#path-exercise','50');
      await page.reload();
      await page.waitForSelector('#debt-result strong');
      assert.equal(await page.inputValue('#path-roll'),'50');
      assert.match(await page.innerText('#debt-result'),/0.00%/);
      await page.selectOption('#path-until','2033-06-30');
      await page.selectOption('#path-rate','14');
      await page.selectOption('#path-price','40');
      await page.selectOption('#path-move','-50');
      await page.selectOption('#path-shock','-50');
      assert.match(await page.innerText('#eth-result'),/0.816%/);
      await page.selectOption('#path-yield','0');
      assert.match(await page.innerText('#eth-table'),/33.1M/);
      await fits();
      if(width===1280){
        for(const [id,size] of [['debt',6480],['eth',12]]){
          const pending=page.waitForEvent('download');
          await page.click('#'+id+'-export');
          const download=await pending;
          const csv=require('node:fs').readFileSync(await download.path(),'utf8');
          assert.equal(csv.trim().split('\n').length,size+1);
          if(process.argv[3]) await download.saveAs(process.argv[3]+'/'+id+'.csv');
        }
      }
      await page.locator('#dilution details').nth(1).locator('summary').click();
      assert.deepEqual(errors,[]);
      await page.getByText('Inspect seniority and liquidation recovery').click();
      await page.waitForSelector('a[href="financing.html#dilution"]');
      await fits();
      assert.deepEqual(errors,[]);
      console.log(width,await page.evaluate(()=>[document.fonts.check('850 40px Archivo'),document.fonts.check('400 17px "IBM Plex Sans"')]));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
