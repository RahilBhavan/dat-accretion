# Treasury stock screener

The weekly build publishes market.html with the reviewed data inline. The main dashboard proxies that page at / and serves scripts, fonts and styles locally. Keep the filenames and embedded data contract compatible across releases. The financing calculator remains available at /index.html and at / with an issuer, period or model query.

## Checks

Generate the same inputs as the Pages workflow. Run `node --test site-src/market/model.test.cjs` after `python -m dat.playbook`. The test checks each price bridge against the observed dollar move and compares current backing with the risk desk. The screener uses the latest period filed by each closing date. Same-day disclosures may have arrived after the close. The rank uses valid observations among the preceding 63 sessions. The final multiple change absorbs everything outside the modeled balance.

## Release

Stage the checked Pages build in weekly/ and place a copy of the approved private static dashboard in a sibling root/ directory. Run `python site-src/market/dashboard.py /absolute/path/to/root` to apply the shell, dependencies and URL rules. Keep the private dashboard outside this repository. Set DAT_SITE to the parent of both directories, DAT_PLAYWRIGHT to the installed Playwright module and CHROMIUM to the browser. Run `node site-src/market/ui.cjs` to exercise both origins locally.

Deploy the isolated root directory without assigning production domains. Check its file manifest against the staged copy and verify the calculator routes. Promote only after the public Pages build contains the current market page and its data. Rerun the browser check with LIVE=1. For rollback, restore the preceding Vercel deployment.
