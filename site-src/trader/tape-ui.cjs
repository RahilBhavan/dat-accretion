// Run against the same DAT_SITE/weekly as the other trader browser tests.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.DAT_PLAYWRIGHT || 'playwright-core');

(async () => {
  const url = pathToFileURL(resolve(process.env.DAT_SITE, 'weekly/trader.html'));
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    for (const width of [320,375,720,1280]) {
      const page = await browser.newPage({viewport:{width,height:950}});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(5000);
      await page.goto(url.href + '?ticker=MSTR');
      await page.locator('.tt-current button').waitFor();
      if (width === 375) await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
      const date = await page.inputValue('[name="tape-date"]');
      assert.match(date, /^\d{4}-\d\d-\d\d$/);
      for (const n of ['1','5','21']) {
        await page.selectOption('[name="tape-sessions"]',n);
        for (const end of ['latest',date]) {
          await page.selectOption('[name="tape-date"]',end);
          await page.selectOption('[name="tape-sort"]','rare');
          const key = page.locator('.tt button[data-issuer="XXI"]');
          await key.focus();
          await page.keyboard.press('Enter');
          assert.equal(await page.inputValue('#symbol'),'XXI');
          assert.equal(await page.inputValue('[name="tape-sessions"]'),n);
          assert.equal(await page.inputValue('[name="tape-date"]'),end);
          assert.equal(await page.inputValue('[name="tape-sort"]'),'rare');
          assert.equal(await page.locator('#tape tbody tr').count(),10);
          assert.ok(await page.evaluate(() => {
            const tape = document.querySelector('#tape');
            const {start,end,stockReturn,coinReturn} = tape.dataset;
            return start < end && Number.isFinite(parseFloat(stockReturn)) && Number.isFinite(parseFloat(coinReturn))
              && tape.scrollWidth <= tape.clientWidth;
          }));
          assert.doesNotMatch(await page.innerText('#tape'), /NaN|undefined|Infinity/);
          if (n === '5' && end === 'latest') {
            const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-moves-csv]')]);
            const lines = readFileSync(await download.path(),'utf8').trim().split('\r\n');
            assert.equal(lines.length,11);
            assert.match(lines[0], /residual,asLarge,prior/);
            assert.match(lines[1], /,5,/);
          }
        }
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Move scanner passed at 320, 375, 720 and 1280 px. Verified date, horizon, keyboard selection, linked returns and CSV.');
  } finally {
    await browser.close();
  }
})().catch(e => {console.error(e); process.exitCode=1});
