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
