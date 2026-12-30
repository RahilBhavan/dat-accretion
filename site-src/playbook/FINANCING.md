# Financing study

The [financing page](../../site/financing.html) uses the same Playbook JSON and net function as the trade simulator. The Pages build serves the generated playbook.json alongside the study. Link to a period with `financing.html?firm=MSTR&from=2026-11-29&to=2026-12-27&price=49400#bridge`. Use BMNR or SBET for ETH comparisons. Other anchors are `#demand`, `#policies`, `#forward` and `#note`.

## How to reproduce it

1. The weekly refresh calls dat.prices, which also updates STRC volume. To update volume alone, run `python -m dat.strc`. The Yahoo daily chart uses exchange dates and excludes the unsettled session. Missing sessions show as unavailable. The offline build reads [the aggregated weekly series](../../data/strc_volume.csv).
2. Run `python -m dat.playbook`, then `node site-src/playbook/model.test.mjs` and `python -m pytest -q tests/test_strc.py tests/test_dashboard.py`.
3. Run the Pages staging commands, then run `node site-src/playbook/financing-ui.test.cjs _site` with DAT_PLAYWRIGHT pointing to an installed playwright-core.

## Comparisons

For each endpoint, keep its stock price and conversion status. Divide coins and net dollar claims separately by that date’s diluted shares. Revalue the dollar component at the test coin price. The ratio of the change in claims per share to the change in gross coins per share gives the common coin price at equality, when finite and positive. Equal gross and equal claims match at all prices. A period includes activity after the opening date through the closing date.

The separate hold comparison retains the opening portfolio and pays recorded carry from cash at each date, with the closing stock mark for conversions. This is a controlled benchmark. Actual alternative payments could have differed. In the December 21 filing the reserve paid $9 million in note interest in addition to dividends. The weekly waterfall includes both. It aggregates exact action effects at weekly marks before rounding. The residual stays visible even when coin repricing is excluded.

## Strategy policies and evidence

The historical comparison holds filed common share counts and net proceeds fixed for the three allocation alternatives. It reprices new purchases at each observation’s close, including partial quarter intervals. Each row’s stress holds the share price fixed while reducing only BTC by 20%. Coverage excludes principal, interest and operations.

The monitor combines quarter splits, divides STRC notional by $100 and counts weeks with a net issue price from $99 to $101. A near-par market close is a separate measure. Daily traded volume includes both sides of a matched transaction counted once. Matching proceeds to weekly coin spending bounds possible funding from concurrent sales. It cannot establish how the issuer spent fungible cash. Annualized rates link to dated issuer notices, with unknown periods left blank.

The forward model uses paired synthetic weekly paths. The MSTR/BTC ratio changes linearly to the specified endpoint. The chosen annual drift is the continuous return parameter before subtracting half the variance in log space. Results use the lower empirical order statistic for each quantile. Failed paths are counted separately and excluded from percentiles. The STRC issuance case explicitly assumes buyers at the entered price. No policy predicts available demand or tests every contractual debt obligation.

## Debt, dilution and ETH rewards

The weekly dashboard and Playbook link to `financing.html#dilution` and `financing.html#staking`. Their controls use separate `path-*` query parameters. They always use the reviewed dates, independently of the attribution window and later weekly observations. The study checks the dated inputs and shows an unavailable message on a missing or incompatible balance.

[Pathways](../../site/pathways-model.js) uses the six-note calendar and the filed December 27 Strategy snapshot. Split each note between the first put and maturity, roll the selected share of principal into 8% debt, stop old coupons and accrue the new coupons through the horizon. Replacement principal matures outside the study. General cash funds principal. Reserve surplus pays dividends and interest. Recompute the minimum after each event. A lower target does not release cash. The BTC sale case pays those charges directly and keeps the reserve intact. No hypothetical BTC sale pays principal.

A single opening common sale covers the remaining gap and any common-funded opening trade. Round new shares up and retain residual proceeds. All thresholds and prices apply only to the modeled paths. The CSV fixes the funding limit at the filed ATM screen. The interactive limit can instead show a shortfall and suppress infeasible ending values. Each horizon starts afresh. A pooled shortfall uses the same charges and a zero threshold. No $100 million illustrative buffer applies to either gap.

The independent ETH test uses the December 27 BitMine and November 2 SharpLink snapshots. Hold diluted shares and claims fixed. Sell reward ETH at a 0.5% cost up to the preferred payout and draw any remainder from cash. No debt principal, costs of operations or issuer financing are simulated for ETH.

Run `node site-src/playbook/pathways.test.cjs` for model checks. The financing UI test also checks the entry links, funding limits, URL persistence, table widths and both CSV downloads. Pass a third argument pointing to an existing QA directory to retain the files. The dashboard requires no private archive, upstream simulation data or additional network access.
