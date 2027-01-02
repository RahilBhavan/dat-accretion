# Methodology

This project measures each capital action by Strategy (BTC), BitMine (ETH) and SharpLink (ETH) since 2026-06-01
on one ruler: Strategy's own net coins per share definition, applied to all three firms. For each action it states the per-share
effect at disclosed prices and the price where that effect changes sign. It makes no judgment on any decision
and gives no forecast.

## Definition and source

The definition comes from the glossary in Strategy's 2026-08-24 FWP:
https://www.sec.gov/Archives/edgar/data/1050446/000119312526363557/d431748dfwp.htm

Per firm, per week (USD unless noted):

| symbol | meaning |
|---|---|
| C | coins held (BTC or ETH) |
| R | USD assets. Strategy: USD Reserve plus USD Cash. BitMine: cash and marketable securities |
| D | principal of convertible notes at or below their conversion threshold. Strategy’s secured facilities are excluded |
| F | Strategy preferred stated face, excluding modeled conversions. BitMine uses BMNP liquidation preference. Legal claims can differ |
| S | modeled common plus awards and shares from in-the-money converts and preferred. This differs from full conversion |
| p | coin close |
| s | common close |
| q | preferred close / $100 notional (STRC for Strategy, BMNP for BitMine) |

N = C + (R − D − F) / p, the net coins. n = N / S, net coins per share. m = s / (p·n), net mNAV.
Amplification = C / N.

A convert or preferred is in the money when the common price is above its conversion price. It then leaves D or F
and its shares join S. This is applied at each date's price, not from a fixed list. Strategy's $39.8M secured
term loan is not deducted, following the glossary. STRE (EUR) converts at 1.147 USD per EUR, the rate implied by
Strategy's KPI API; the Friday 12:30 PM New York fixing Strategy uses is not published.

## The five formulas

An action moves x dollars. With k = x / (p·S), the first-order change in n is:

| # | action | Δn | adds when |
|---|---|---|---|
| 1 | issue common | k·(1 − 1/m) | m > 1 |
| 2 | buy back common | k·(1/m − 1) | m < 1 |
| 3 | issue preferred | k·(1 − 1/q) | q > 1 |
| 4 | retire preferred | k·(1/q − 1) | q < 1 |
| 5 | buy or sell coins | 0 | neutral on day one |

The break-even line is m = q. Strategy's rotation (1 and 4: issue common, retire STRC) adds while m > q, so it
stops adding when STRC trades above $100 × m. BitMine's rotation (3 and 2: issue BMNP, buy back common) adds while
m < q, so it stops adding when BMNP trades below its $100 liquidation preference × m.

Test anchor: the Bitcoin Magazine STRC week, $24.998M retiring $28.893M notional (q = 0.8652), adds
(1/q − 1)·x = $3.895M to common. The tests reproduce it to the dollar.

## Attribution order

Each week's observed change in n is n at this week's balances and prices minus n at last week's. It is split in
this order. Each step recomputes n exactly; the rest is the residual.

1. Price: last week's balances revalued at this week's coin price.
2. In-the-money flips: converts or preferred crossing their conversion price at this week's common price.
3. Each action, in actions.csv order, at its own price: common at its average sale or repurchase price, preferred at
   q = average price / 100 (BMNP issue: $80, q = 0.80), coins at their USD cost.
4. Carry: preferred dividends and convert interest paid from R.
5. BitMine only: estimated share issuance (see below), at that week's BMNR close.
6. Residual: observed change minus the sum of the above.

The page draws each part in basis points of that week's n (Δn / n × 10,000), so the three firms share one scale, and gives it in its details as value to common: Δn × S × p at this week's S and p. First-order values use the
table's formulas. Exact values use the cash received and the actual change in claims and shares.
Gross proceeds less net proceeds measure discounts, commissions and expenses. The formula gap can differ.

### Dated reconciliations

**Strategy, September 30, 2026.** The [October 5 8-K](https://www.sec.gov/Archives/edgar/data/1050446/000119312526413164/mstr-20261005.htm)
gives activity for September 28–30. The weekly series rolls $6,020 million forward by subtracting $102.6 million for STRC,
leaving $5,917.4 million. The [November 2 10-Q](https://www.sec.gov/Archives/edgar/data/1050446/000105044626000060/mstr-20260930.htm)
reports September 30 USD Assets of $5.80 billion. At the displayed midpoint the weekly estimate is $117.4 million higher.
The quarterly figure combines the USD Reserve and USD Cash. Consolidated cash has a different scope.

| USD millions | September 30 close | September unexplained | October 1–4 flow | October 4 close | October unexplained |
|---|---:|---:|---:|---:|---:|
| Weekly ledger | 5,917.4 | 0.0 | −207.0 | 5,713.4 | +3.0 |
| Quarterly midpoint reconciliation | 5,800.0 | −117.4 | −207.0 | 5,713.4 | +120.4 |

The same $3 million remains across both periods. Footnote (1) of the repurchase table assigns $80.4 million of
USD Cash and $22.2 million of earned interest to the September purchases. The ledger dates the interest proxy
to October 4. The interest recognition date and the allocation of the $142.5 million reserve draw between the
periods remain unknown. The weekly check still compares the September 27 and October 4 disclosed anchors.

**BitMine, June 2026.** The [BMNP release](https://www.sec.gov/Archives/edgar/data/1829311/000149315226028622/ex99-1.htm)
reports 3.5 million shares at $80 and about $273.8 million net. Gross proceeds of $280 million imply $6.2 million
in deductions. On the pre-issue share count, $350 million face value less net proceeds gives a $76.2 million
reduction in common backing. The first-order reduction is $68.45 million because it applies the 0.80 price ratio
to net proceeds. The $7.75 million difference equals the deductions divided by 0.80.

**SharpLink, June 28, 2026.** The [share issue](https://www.sec.gov/Archives/edgar/data/1981535/000149315226029804/form8-k.htm)
closed June 23. The [buyback and ETH purchase](https://www.sec.gov/Archives/edgar/data/1981535/000149315226031202/form8-k.htm)
both fall in June 24–26. The [Q2 equity statement](https://www.sec.gov/Archives/edgar/data/1981535/000149315226036620/form10-q.htm)
supplies $73.331 million net issuance proceeds and $10.022 million treasury stock cost. The archived ledger
applies purchases before issuance. Replaying issuance first increases its contribution by about $109,079
at the closing share count and ETH price. The two purchase contributions offset that change in aggregate.
The filings do not establish their relative order. Total backing and closing shares are unchanged.

## Labeled estimates and decisions

| decision | reason |
|---|---|
| Strategy R is taken as each 8-K states it, not rolled forward. From 2026-08-02 the roll is a check within each filing's rounding (half the last disclosed digit of each figure). | Filings round R to the nearest $1M, $10M or $100M and, before August, do not itemize flows into it. Before 2026-08-02 the unexplained change lands in the residual, labeled. |
| Before 2026-08-23 Strategy R is the USD Reserve alone. | USD Cash was first disclosed that week, funded by that week's MSTR sale proceeds (8-K filed 2026-08-24). |
| Quarter-end holdings rows state no balance. 2026-09-30 rolls R from the 9/27 8-K by the filed cash flows dated after it; 2026-06-30 carries R from the prior 8-K. | At 9/30 both neighbouring balances include USD Cash, so the flows that move R are filed per sub-period. At 6/30 R is the USD Reserve alone, whose flows are filed per 8-K period only. |
| Strategy's class A count starts from the Q3 10-Q cover (2026-10-25) and each preferred's notional from the Q2 10-Q (the Q3 10-Q agrees, apart from STRC repurchases not yet settled at 9/30); both roll by each 8-K's sales and repurchases. | The weekly 8-Ks give flows, not levels. |
| Two Strategy 8-Ks (filed 6/15 and 8/03) disagree with the next week's holdings by 1 BTC; both are listed as known filing gaps. | The next filing balances only from the corrected figure. Any other 1 BTC miss fails the parser. |
| BitMine R is its stated "total cash & marketable securities", labeled as including securities. BitMine's BTC and equity stakes are excluded. | Strategy's definition counts only the coin reserve and USD assets. |
| BitMine S is estimated between filings: anchored to the 10-Q counts for 2026-05-31 (579,652,432) and 2026-07-09 (603,226,394) and, from the FY-end 10-K, the 2026-08-31 balance sheet (613,267,022) and the 2026-11-04 cover (626,451,021), rolled by disclosed buybacks, with unreported issuance estimated as the week's unexplained change in R divided by the BMNR close. Between the anchors the estimates are scaled to land on the next anchor's count; after the latest anchor they accumulate until the next filed count. | BitMine does not state its share count weekly, and about $1.08B of cash arrived 8/16 to 9/20 with no stated source. Known bias: ETH counted as bought includes staking, which raises S by about 0.43% by 2026-09-20; the latest filed count (the 10-K cover count of 2026-11-04, week ending 2026-11-08) resets it, and it builds again after that. |
| The USD of each BitMine ETH purchase is units × that week's ETH close. | Releases give ETH bought in coins only. Coin trades are neutral on day one, so this does not move n. |
| No BitMine staking rows. The stated holdings change is the week's ETH change. | "ETH acquired" equals the stated change in 13 of 16 weeks, so a separate staking estimate would count it twice. Releases do not separate staking rewards from purchases. |
| One BitMine release dated "As of June 28" is assigned to 2026-07-05. | The release's own staking sentence and dateline give July 5. |
| BMNP q uses its $100 liquidation preference. | Certificate of Designations. After a follow-on BMNP sale the preference floats to max($100, last sale price, 10-day average). |
| STRC retirements use the 8-K's disclosed average price where given, else the daily close. | The filings do not always state it. |
| The residual test applies to Strategy weeks with a reserve check from 2026-08-02. The September 30 holdings row has no independent reserve check. A week passes if the residual is under 5% of the week's change, or within that week's R rounding. | R is checked only from that date. A quiet week with rounded disclosures would otherwise fail with nothing wrong (8/30: $10.6M on a $107M week, inside ±$20M rounding). BitMine residuals are reported, not tested. |
| SharpLink rows exist only on the dates its filings state ETH holdings (2026-06-16, 06-28, 06-30, 08-03, 09-30 and 11-02 so far); nothing is carried forward between them. | SharpLink files no weekly holdings update. |
| SharpLink C is its stated Total ETH Holdings: native ETH plus LsETH and weETH at the stated as-if-redeemed equivalence. | The filings state the total and its three parts; the parser checks that the parts sum to the total. |
| SharpLink carry rows: the stated ETH change less stated purchases, labeled inferred staking and LST accrual. | SharpLink states its purchases separately (unlike BitMine, whose "acquired" figure includes staking). |
| SharpLink R is balance-sheet cash at 2026-06-30 and 2026-09-30, rolled to other dates by filed cash flows. S uses the 10-Q counts for 2026-06-30, 2026-08-03, 2026-09-30 and 2026-11-03 (Q2 and Q3 10-Qs), rolled by filed issuance and buybacks, plus RSUs, performance RSUs and in-the-money warrants (July grants taken as of 7/31, an assumption; from 9/30 the Q3 10-Q's award counts). A buyback after SharpLink's last filed holdings date waits, listed as pending, for the next one. Issue and buyback USD come from the 10-Q equity statement. | Cash is stated only at quarter ends; the 10-Q gives net proceeds and treasury cost. Operating costs and staking revenue are not in R. |
| SharpLink has no preferred, so no q and no rotation line: issuing common adds while m > 1, buying back common while m < 1. Its map marks sit at q = 1. Its residuals are reported, not tested. | 10-Q 6/30: no preferred, debt or converts outstanding. |

## Data sources

| source | use |
|---|---|
| Strategy 8-Ks, EDGAR CIK 1050446 | weekly ATM sales, STRC repurchases, BTC trades, USD Reserve and Cash |
| Strategy Q2 and Q3 10-Qs | shares, each preferred's notional, converts |
| https://api.strategy.com/btc/bitcoinKpis | netSatsPerShare, amplification, mNAV (current value only; saved daily) |
| BitMine 8-K releases (ex99-1), EDGAR CIK 1829311 | ETH held, buybacks, BMNP offering and dividends, cash |
| BitMine 10-Q (5/31) and Certificate of Designations | shares, balance sheet anchor, BMNP terms |
| SharpLink 8-Ks and ex99-1 releases, EDGAR CIK 1981535 | ETH held on stated dates, registered direct offering, buybacks, ETH purchases |
| SharpLink Q2 and Q3 10-Qs | shares, cash, warrants and awards, net proceeds, treasury cost |
| [SEC fails-to-deliver files](https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data) | closing prices of MSTR, STRC, STRK, STRF, STRD, BMNR, BMNP, SBET |
| IEX | the last trade on that exchange, for recent days until the SEC price is posted. Data provided for free by IEX. By accessing or using IEX Historical Data, you agree to the IEX Historical Data Terms of Use. (https://www.iex.io/legal/hist-data-terms) |
| Uniswap pools on Ethereum | BTC and ETH, ten-minute averages ending at 00:00 UTC |
| strategicethreserve.xyz | was the independent check of BitMine and SharpLink ETH holdings; winding down |
| BitMine 10-Q (5/31) and 10-K (8/31), ETH units | period-end check of the weekly releases' ETH |

Each week uses the common stock's latest free price within seven days of its end (nine for the week ending December 20, 2026, because no free price exists from December 12 to 22), and the coin price for that date. The preferred keeps its own date. With no preferred price within seven days, the week shows a break-even and no close. In a test against the official closes of June to November 2026, this moved STRC's weekly price by 0.42% on average and BMNP's by 0.78%, over 27 and 20 priced weeks. No week changed side. Every row of `data/actions.csv`
links to its SEC filing. EDGAR requests identify the project in the User-Agent and stay under 10 per second.

## Done check

`python check.py` runs daily after the KPI snapshot and exits 0 only if every assertion passes. Network failures
count as failures.

1. Rebuilt netSatsPerShare within 0.5% of the live API: the latest Strategy state, revalued at the API's BTC price
   and the live MSTR price.
2. Rebuilt amplification within 0.5% of the API.
3. BitMine rolled ETH within 0.1% of strategicethreserve.xyz at that site's snapshot week. A snapshot more than 6 weeks
   old is labeled STALE and passes. SharpLink stated ETH within 0.1% at the site's snapshot date, with the snapshot no
   more than 6 weeks before SharpLink's own last filed holdings date (not the calendar, since SharpLink files rarely).
   While the site is retired, both rows print SKIP and are left out of the pass count. BitMine's weekly ETH is also compared
   with the units its 10-Q and 10-K state at period end, within 0.1%. Same company, separate filings.
4. The residual test above, for Strategy weeks with a reserve check from 2026-08-02. SharpLink residuals are printed per filed
   date, not tested.
5. Every filing link in `data/actions.csv` returns HTTP 200 from EDGAR.

The result and its run time appear in the page's Method section.
