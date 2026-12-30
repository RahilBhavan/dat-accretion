# Weekly price marks and disclosed balances

The Capital allocation view uses two kinds of evidence. Strategy, BitMine and SharpLink retain the existing diluted transaction ledger. The other seven series measure selected net treasury assets per period-end basic common share. The results are not directly comparable across these two groups.

## Rebuilding the input

The frozen December 29, 2026 snapshot lives in site/weekly-seven.json. Each balance records the measurement date, date available, filing URL, units, shares, dollars of cash, other included assets, debt, senior claims and UTC coin price. For each filing open the linked balance sheet and debt notes and check amounts in thousands against the full-dollar inputs. Use outstanding shares, excluding treasury shares. The comparison uses unconverted debt and excludes possible dilution. Do not infer a missing trade from a change in a reserve. Other disclosures are shown separately and never fed into the net calculation.

- ASST uses both columns of the July 6 update, then closing columns through December 28. Reconcile each prior column against the previous close. Combine A and B. Add STRC at reported fair value. Deduct SATA and SATS at their stated $100, excluding variable liquidation adjustments. Weekly counts include sales awaiting settlement. Use reported whole BTC balances. The separately announced December 5 purchase appears in the following roll and must not be added twice.
- XXI uses Class A, the Bitcoin per share denominator, and approximately $486.5 million of notes at issue principal.
- NAKA includes pledged Bitcoin and $165 million face of the Kraken facility, at dollar parity for USDT. The subsequent $15 million repayment has no matched reserve reconciliation.
- FWDI uses both SOL equivalent totals from the October 1 exhibit. Start the as-disclosed series only after that release. The June loan amount includes digital borrowing. The subsequent refinancing and collar contracts need new matched balances.
- HSDT uses total SOL exposure, including indirect interests. Deduct redemption values of $8.1 million and $9 million because the denominator excludes the redeemable shares. Include $15 million due to the broker on September 30. This is a point-in-time settlement claim.
- DFDV includes only the direct SOL line, in thousands, plus pledged digital assets at reported dollar value. Deduct the digital financing liability, $126.052 million convertible principal and September CHAD at $10 stated. The separate weekly SOL equivalent totals include other positions. Never add them to direct SOL. Omitted assets make this narrow measure unsuitable as a solvency indicator.
- UPXI includes locked SOL. Debt includes short-term treasury debt, June subsidiary notes and both convertible principals. The December retirement and associated pre-funded warrants are one transaction, shown separately.

## Timing and calculation

BTC uses data/prices.csv. SOL uses the close field of the linked Coinbase SOL-USD UTC daily candles. Archive the reviewed marks when updating because the public window rolls. Weekly marks use Sundays and the partial cutoff. The default uses the last full balance available by the UTC close. Retrospective mode selects by balance date, which can use information published later. When multiple balances become available in the same week the latest wins. All individual balances remain selectable.

Start with coin units plus cash and other included assets less debt and senior claims translated into coins. Divide by basic shares. Reprice opening net dollar claims at the closing price, then change each holding and claim at opening shares. Apply the new denominator last. The component sum equals the closing estimate less opening estimate. The balance effect includes all non-price changes. Paid carry can affect cash and is never deducted a second time. The method cannot identify management performance, accrued carry or unreported transaction timing. A gap in reported balances has no observable transaction effect.

Run node site-src/playbook/weekly-seven.test.cjs. The test checks the price bridge, all available balance pairs, both weekly time rules and a separate close calculation for Strive.
