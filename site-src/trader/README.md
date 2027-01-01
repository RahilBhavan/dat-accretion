# Stock moves & hedges

Start with a stock that moved differently from its coin. Select it to review disclosures, test the same move on a position and compare the hedge with stock alone. The examples assume a position and budget. They do not report actual fills.

## Data and clocks

Run `python -m dat.trader` to download the latest 180 completed paired sessions into `site/trader-prices.json`. The command uses Yahoo Finance daily stock closes and the regular-session calendar from its MSTR hourly response. It pairs each session with a ten-minute average coin price ending at that close, and another ending at the next UTC midnight. Both come from Uniswap v3 pools on Ethereum (`dat/onchain.py`), so no price vendor is involved. BTC is WBTC, SOL is Wormhole SOL and the dollar is USDC: a lost peg would make the price wrong. This means an early close, a daylight saving change and a weekend use the actual session endpoints. Each price file records its stock request URLs, the pools used, observation times and retrieval date. Saved coin prices are reused, because past blocks never change. A missing leg or an older panel leaves the previous snapshot in place. The weekday refresh checks the panel separately. Failed downloads warn and retain the prior panel. Changed observations go through the usual release checks.

The scanner subtracts the stock return implied by the coin move at the fitted slope. It fits with an intercept over 63 matched returns ending before the starting date. A five-session comparison uses the entire five-session return on each side. The historical count includes earlier windows ending by the opening date, each using its own earlier fit. These windows overlap. The count is descriptive and does not measure the probability of a reversal.

The position replay applies each observed move separately to the latest dollar exposure. It refits a rolling hedge before each move. The midnight check changes both coin endpoints and holds the hedge constant. A fixed loss budget gives a historical whole-share boundary. Costs are assumed basis points on absolute opening coin notional for one round trip. No stock costs, margin, borrow, dividends, interest, tax or fill assumptions are included.

The stress grid holds the starting hedge units fixed. Net backing uses the latest complete balance filed by the paired date, including same-day releases that may have arrived after trading. The three weekly models rerun dilution tests at each stock mark. The other seven use a narrower disclosed balance per basic share. Review the scope beside the result. Partial filings stay visible in the filing list.

Positions and reviewed filings stay in browser storage. A saved position keeps its original hedge quantities for subsequent close comparisons. Loading its assumptions updates prices and refits beta. The joint stress applies saved exposures and ratios to the same historical intervals across stocks, so it uses information that may postdate those intervals. It does not simulate a trading track record.

## Verification

Rebuild the filing inputs with `python -m dat.playbook`. Run `node --test site-src/trader/*.test.cjs` and `python -m pytest -q tests/test_trader.py`. Browser checks use the project's existing Playwright setup. Set DAT_SITE to the parent directory of the staged weekly folder, DAT_PLAYWRIGHT to the installed module and CHROMIUM to the browser executable, then run each *-ui.cjs file with Node. The desk check covers ticker selection, saved positions, loss limits, downloads and offline operation.
