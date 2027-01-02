# Treasury deployment replay

Run from the checkout root with Node 24.

```sh
node --test site-src/deployment/model.test.cjs
node site-src/deployment/research.cjs
```

The two static pages share the existing DAT shell. Load `site/deployment.html` to change assumptions. The study in `site/cost-of-waiting.html` reports the default run and specified sensitivities. Inputs stay in the browser. No customer records, external APIs or filings feed this model.

## Historical component

`data/btc_month_end.csv` holds month-end prices read from Uniswap pools on Ethereum: each is an average over about ten minutes, ending at the last block by 00:00 UTC after the last day. No price vendor is involved. BTC is WBTC and the dollar is USDC. v2 pools cover May 2020 to November 2021 and the deeper v3 pools the rest. Over the 61 months that have both, the median gap is 0.14% and the largest 0.49%. These pools opened in May 2020, so the 2014 to 2019 cycles are not covered. Until January 2, 2027 the study used a Kaggle file taken from Investing.com, without clearance for paid use.

```sh
python site-src/deployment/history.py            # rebuild the returns offline
python site-src/deployment/history.py --extend   # first read any finished month not yet saved
```

The first return runs from May to June 2020. Each starting month uses 12 past returns to reconstruct its trailing high and 24 future returns for evaluation. Trades use only current and prior marks. Month zero is the starting close. Windows overlap. Same-close execution is an assumption.

## Synthetic components

All financing is illustrative. No historical STRC quotes, buyback capacity or execution records are inferred. The round balance and issuance values in `site/deployment-model.js` make the costs of a $1 billion raise easy to inspect. The 12% annual dividend tests the proposed scenario. The 4% cash yield, 1% fee, 0.5% execution cost and optional designated reserve are choices. The gate uses a fixed offer as a proxy for demand. The high test can exclude issuance, never reschedule it. The November 2021 example shows when waiting helps. The note also includes January 2024 when it hurts.

The flexible policy assumes an initial preferred quote of $98 per $100 face and common at 105% of NAV. A 20% BTC drawdown scales these by 0.95 and 0.90 respectively. The 5% and 15% discount requirements are checked after friction. The dividend reserve can service new preferred dividends only. The separate operating cash floor remains untouched. These scenario rules do not replicate a filed reserve policy. Fixed senior claims have no additional service cost in this experiment.

The synthetic alternative uses 24 seeded Box–Muller shocks centered and scaled to the chosen annualized population volatility of monthly log returns, with geometric growth fixed at the selected rate. Its endpoint is predetermined. It illustrates sequence effects only.

CSV amounts are USD millions except price, NAV per share and average cost in USD. Shares are millions, BTC quantities are whole-coin units. Each policy exports completed months only, with failure month and cash shortfall on every surviving row. Interest covers total cash. Paid and earned are cumulative. Runway excludes the floor and ignores future income and trading. A blank runway means no current dividend due. Drawdown is the largest percentage loss in common NAV per share from a running peak since before issuance. Net sats convert that NAV at the current BTC mark. The break-even entry holds all other ledger flows fixed and can be infeasible if those flows would change. The separate one-year hurdle isolates untouched proceeds, applies monthly dividends and interest, then assumes an instant recovery to the opening mark after one purchase. Neither calculation predicts future prices.
