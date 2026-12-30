# DAT fundamentals and Playbook integration

The browser loads `site/playbook-model.js` as `PlaybookModel`. Node can require the same module. The weekly inputs come from `python -m dat.playbook` and the statements from `python -m dat.fundamentals`. The two series use different dates. Keep the balance date, closing date, SEC filing date and original URL with each observation. Figures in dollars use full units and rates use fractions in model calls.

## Weekly models

Each entry of `playbook.json.firms[ticker].weeks` includes coins C, dollar reserve R, common shares plus awards common, preferred face by series prefs, options, coin close p, common close s and preferred quote divided by par q. Firm metadata supplies conversion prices, notes, dividend rates and the stated rate horizon. BitMine has estimated share counts and includes securities in reserves. SharpLink is irregular.

| Method | Inputs and calculation |
| --- | --- |
| net(w, firm) | Add shares for in-the-money converts and options to obtain S. Leave unconverted debt D and preferred face F as claims. Net coins per share n = (C + (R − D − F) / p) / S. Net mNAV m = s / (p × n). |
| payout, coverage | Sum preferred face times stated annual rate. Divide R by that payment for years of cover. No payout returns null coverage. |
| simulate | Recompute net after raising cash and again after spending it. Source and use can change coins, cash, common shares or preferred face. Charge fees and impact on stock legs. |
| replay | Carry the difference between hypothetical and filed balances through each week. Rules cover common repurchases, preferred retirements or skipping common issuance. |
| stress | Change coin price with conversion status fixed. Zero common backing occurs at max(0, (D + F − R) / C). |
| deal | Net proceeds = shares × price × (1 − fee). Add proceeds and new shares, then recalculate with all warrants exercised at strike. Break-even offer price = p × n / (1 − fee). |
| funding | Assume a single price change move, selected series rate coupon, annual dollar costs outflow, ETH stake fraction stake and net reward rate reward. Ending cash = R + ETH staked × shocked price × reward − preferred dividends − outflow. A negative result is a funding gap. Required yield divides the uncovered payments by staked value. No principal payments or new financing. |
| bridge(a, b) | Stock close = p × n × m. Change p first, n second and m last. Each dollar effect is the difference between successive products. The order determines how interactions are assigned. |

## Financial statements

`fundamentals.json` contains the SEC tag dictionary and companies keyed by ticker. Balance sheet facts match the report end. Flow facts use the longest operating cash span in that filing. Missing inputs stay unavailable. Raw crypto marks and costs have inconsistent scopes and sign conventions, so the site excludes them from ratios.

- Liquidity uses current assets divided by current liabilities, cash divided by current liabilities and working capital as their current asset and liability difference. Leverage uses total liabilities divided by assets.
- Cash after capital spending subtracts PP&E purchases from operating cash. Cash before financing adds operating and investing cash. When this sum is negative, net financing divided by its absolute value gives the share funded. The earnings comparison subtracts net income from operating cash.
- Prior-year changes require both fiscal dates to match a year earlier. Market risk uses 64 split-adjusted closes ending on or before the report date within five calendar days, spanning at most 110 days. The outputs are price change, worst drawdown from a running peak and sample standard deviation of 63 simple daily returns. No dividend adjustment. Common 13F totals require an exact quarter match and became public later.

Run `node site-src/playbook/model.test.mjs` and `.venv/bin/python -m pytest -q tests/test_fundamentals.py tests/test_playbook.py` from the project root.
