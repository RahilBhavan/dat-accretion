# What the filings show, 2026-05-31 to 2026-12-20

A dated snapshot. It covers Strategy and BitMine through the week ending 2026-12-20 and SharpLink through its last filed
holdings date, 2026-11-02. Every figure is computed from the CSVs in `data/` as of 2026-12-26; the [memo](memo.md) has the
current week. Definitions are in the [methodology](methodology.md). The metric is Strategy's own net coins per share
definition, applied to all three firms.

## Net coins per share

| firm | first date | last date | coins held, first → last | diluted shares S, first → last | change in net coins per share |
|---|---|---|---|---|---|
| Strategy | 2026-05-31 | 2026-12-20 | 843,706 → 855,000 BTC | 362.4M → 454.6M | −20.35% |
| BitMine | 2026-05-31 | 2026-12-20 | 5,416,901 → 6,115,953 ETH | 583.6M → 620.4M (estimated) | +0.52% |
| SharpLink | 2026-06-16 | 2026-11-02 | 875,776 → 895,117 ETH | 210.5M → 221.5M | −1.14% |

These are the values on the first and last dates, not the range between them.

Net coins subtract debt and preferred stock, converted to coins at that week's price. When the coin price falls, the same
dollar claims take more coins. Bitcoin closed at $73,501 for Strategy's first week and $45,715 for its last. In the split
below, price accounts for −$5,444.9M of Strategy's −$5,862.3M.

## Split by cause

Value to common: the change in net coins per share × S × coin price, summed over the filed weeks. Each figure is
rounded on its own, so a column can miss its total by $0.1M.

| cause | Strategy | BitMine | SharpLink |
|---|---|---|---|
| Coin price | −$5,444.9M | +$220.1M | −$28.5M |
| In-the-money flips | −$338.4M | −$1.1M | −$44.4M |
| Common stock sold | +$634.8M | none filed | +$7.0M |
| Common stock bought back | none filed | +$50.6M | +$4.3M |
| Preferred sold | none filed | −$77.1M | no preferred |
| Preferred bought back | +$129.9M | +$0.1M | no preferred |
| Coin trades | −$33.6M | $0.0M | −$0.4M |
| Estimated issuance | n/a | −$20.0M | n/a |
| Dividends, interest, staking | −$553.3M | −$17.5M | +$21.1M |
| Residual | −$256.7M | −$75.5M | −$20.2M |
| Observed | −$5,862.3M | +$79.5M | −$61.1M |

Coin trades are neutral at the week's close. Strategy's −$33.6M is the gap between its trade prices and the closes used here.
Its residual is −$257.4M before 2026-08-02, when the filings did not itemize cash flows, and +$0.7M since.

## What was filed after the first week

| firm | action | weeks | dollars | units |
|---|---|---|---|---|
| Strategy | sold common | 24 | $9,550.3M | 97,532,796 shares |
| Strategy | retired STRC | 23 | $4,034.9M | $4,164.8M notional |
| Strategy | bought bitcoin | 17 | $1,294.7M | 18,210 BTC |
| Strategy | sold bitcoin | 4 | $429.3M | 6,916 BTC |
| BitMine | sold BMNP | 1 | $273.8M net | $350.0M notional |
| BitMine | bought back common | 7 | $514.3M (part estimated) | 33,106,000 shares |
| BitMine | bought back BMNP | 1 | $1.0M | $1.03M notional |
| BitMine | acquired ether | 29 | $1,375.8M (estimated at weekly closes) | 699,019 ETH, staking included |
| SharpLink | sold common | 1 | $73.3M net | 10,013,351 shares |
| SharpLink | bought back common | 1 | $10.0M | 2,132,773 shares |
| SharpLink | bought ether | 1 | $16.1M | 10,000 ETH |

Strategy's STRC retirements averaged $96.88 per $100 of notional.

## When each preferred crossed its break-even

Break-even is $100 × net mNAV. Strategy's rotation adds while STRC is below it. BitMine's adds while BMNP is above it.

- **STRC closed below break-even in 31 of 32 filed weeks.** The exception is the week ending 2026-11-29: STRC closed at
  $98.90 against $96.84. A week later break-even was $115.12 and STRC closed at $87.06.
- **BMNP crossed once in 27 market closes.** It closed below break-even for 17 weeks from June 21 through October 11,
  then above for 10 weeks through December 20. The June 14 observation uses the $80 issue price. On October 11,
  removing estimated staking rewards from cash purchases and refitting to filed counts moves the common multiple
  from 0.996660 to 0.997243. Both exceed the preferred ratio of 0.995300.
- **BitMine's BMNP sale and its common buybacks fell in different weeks.** The sale was booked in the week ending 2026-06-14.
  The buybacks run from the week ending 2026-07-19 to the week ending 2026-12-13; BMNP was above break-even in 2 of those 7
  weeks (10/25 and 12/13).

## Limits

- BitMine's share count is estimated between filings and may change when the company files again. The refit removes 0.039% of December 20 diluted shares. The separate 0.32% bound ignores anchor scaling. Its next
  10-Q will replace those estimates, so its rows here can change.
- BitMine's and SharpLink's residuals are reported, not tested.
- SharpLink has six filed dates. Nothing is filled in between them.
- These are effects at disclosed prices. They don't say what would have happened without a trade.
