# At net mNAV 1.042, Strategy's STRC rotation adds net sats per share while STRC trades below $104.17; at 0.861, BitMine's BMNP rotation adds net ETH per share while BMNP trades above $86.12 (week ending 2026-12-20)

| Firm | Week ending | Net mNAV m | Preferred close | Break-even ($100 × m) | Rotation adds while |
|---|---|---|---|---|---|
| Strategy | 2026-12-20 | 1.042 | STRC $95.08 | $104.17 | STRC below break-even |
| BitMine | 2026-12-20 | 0.861 | BMNP $96.00 | $86.12 | BMNP above break-even |
| SharpLink | 2026-11-02 (last filed) | 0.697 | no preferred | m = 1 | issue if m > 1; buy back if m < 1 |

<sub>STRC closed at $95.08 on 2026-12-18 (q = 0.9508). BMNP closed at $96.00 on 2026-12-18 (q = 0.9600). SBET closed at $6.49 on 2026-11-02. SharpLink's filings state ETH holdings only on 2026-06-16, 2026-06-28, 2026-06-30, 2026-08-03, 2026-09-30, 2026-11-02. BitMine is shown as of 2026-12-20: a later filing is not yet included. Strategy is shown as of 2026-12-20: a later filing is not yet included.</sub>

<sub>Key. m, net mNAV: share price over net coin value per share. q: preferred close over its $100 notional. Net sats: net bitcoin per share in satoshis (100 million per BTC). Rotation: for Strategy, sell common and retire STRC; for BitMine, sell BMNP and buy back common. STRC: Strategy's perpetual preferred, $100 stated amount. BMNP: BitMine's 9.50% cumulative preferred, $100 liquidation preference. A rotation is a test, not a record of trades: BitMine's filings show 1 BMNP sale, week ending 2026-06-14; and 1 BMNP buyback, week ending 2026-12-20. A preferred buyback alone adds while its price is below $100, at any m.</sub>

Digital asset treasury (DAT) companies hold bitcoin or ether and raise money by selling stock. This memo measures each share sale, buyback and preferred trade since 2026-06-01 with Strategy's own net coins per share definition, applied to all three firms (glossary, Strategy's 2026-08-24 free writing prospectus, FWP). Net coins N are coins held (C) plus USD assets (R), less out-of-the-money convertible debt and preferred notional, converted to coins at the coin price; n is N per fully diluted share, and S is that share count.

Issuing common adds to n while m is above 1; retiring preferred adds while q is below 1. So Strategy's rotation adds while m > q and stops adding when STRC trades above $100 × m; BitMine's adds while m < q and stops adding when BMNP trades below $100 × m. SharpLink has no preferred, so no rotation line applies.

STRC closed below its break-even in 31 of 32 filed weeks, and BMNP closed below its break-even in 18 of 28. SharpLink's m was below 1 on 6 of 6 filed dates.

| Since first week | Strategy | BitMine | SharpLink |
|---|---|---|---|
| Coin price | −$5,444.9M | +$220.1M | −$28.5M |
| In-the-money flips | −$338.4M | −$1.1M | −$44.4M |
| Filed actions | +$731.0M | −$26.5M | +$10.9M |
| Estimated issuance | n/a | −$20.0M | n/a |
| Carry | −$553.3M | −$17.5M | +$21.1M |
| Residual | −$256.7M | −$75.5M | −$20.2M |
| Observed | −$5,862.3M | +$79.5M | −$61.1M |

<sub>Value to common (change in n × S × coin price) by cause, summed from each firm's first week (Strategy and BitMine 2026-05-31, SharpLink 2026-06-16); the parts sum to the observed change before rounding. Strategy's residual is −$257.4M before 2026-08-02, when the 8-Ks did not itemize cash flows, and +$0.7M in the weeks since, which the R check tests against the filings. BitMine's and SharpLink's residuals are report only.</sub>

![Break-even map: m against q, one mark per firm-week](map.svg)

---

<sub>Closest weeks to the line: Strategy 2026-11-22, m 1.05% above q; BitMine 2026-10-11, m 0.14% above q. BitMine's estimated diluted share count S carries an upward bias of up to 0.32% of S by 2026-12-20 because its releases count staked ETH as purchased, which this memo costs as cash; the bias raises m by the same proportion, and removing it moves m from above q to at or below it in 1 of 28 BitMine weeks (2026-10-11), where BitMine's rotation would add.</sub>

<sub>Period: Strategy weeks ending 2026-05-31 to 2026-12-20 (32 filed dates, including the 2026-06-30 and 2026-09-30 quarter-end holdings rows); BitMine weeks ending 2026-06-14 to 2026-12-20 (28 weeks with a BMNP price; BMNP was issued 2026-06-10); SharpLink filed holdings dates 2026-06-16 to 2026-11-02 (6 dates; SharpLink states holdings only on those dates, and this memo carries nothing forward between them).</sub>

<sub>Sources: Strategy weekly 8-Ks, Q2 and Q3 10-Qs (EDGAR CIK 1050446); BitMine weekly 8-K releases, the 5/31 10-Q and the 8/31 10-K (EDGAR CIK 1829311); SharpLink 8-K releases, Q2 and Q3 10-Qs (EDGAR CIK 1981535); Yahoo Finance daily closes for MSTR, STRC, STRK, STRF, STRD, BMNR, BMNP and SBET; CoinGecko BTC and ETH closes. Each week uses closes from the last US trading day on or before the week's end.</sub>

<sub>Labeled estimates: this memo estimates BitMine's diluted share count S between filings. It anchors S to the share counts for 2026-05-31 and 2026-07-09 (10-Q) and 2026-08-31 and 2026-11-04 (10-K) and estimates unreported issuance as the week's unexplained change in cash divided by the BMNR close. BitMine's USD assets R are its stated cash and marketable securities, so R includes securities. The USD of each BitMine ETH purchase is units × that week's ETH close. SharpLink's coins held C include the liquid staking tokens (LSTs) LsETH and weETH at their stated as-if-redeemed ETH equivalence; its ETH change beyond stated purchases is inferred staking and LST accrual; its R is balance-sheet cash at 2026-06-30 and 2026-09-30; other dates roll it by filed cash flows.</sub>

<sub>Page: https://rahilbhavan.github.io/dat-accretion/. Method: https://github.com/RahilBhavan/dat-accretion/blob/main/docs/methodology.md. Code and data: https://github.com/RahilBhavan/dat-accretion. Definition source: https://www.sec.gov/Archives/edgar/data/1050446/000119312526363557/d431748dfwp.htm.</sub>
