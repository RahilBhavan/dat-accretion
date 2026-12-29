# Daily updates and Strategy's history since 2020

How the page is repriced between filings, and how the history files before June 2026 are built.

## Between filings

The daily Pages build runs `DAT_DAILY_CLOSES=1 python -m dat.build_site` after the existing check passes. For Strategy and BitMine it matches the common, preferred and coin closes by date, then runs the last balance through the engine at those prices. Exchange and UTC closes have different cutoffs. Dilution follows the common close. Holdings and financing stay fixed. A held firm gets no new comparison. SharpLink has no preferred. The dated inputs are in `daily` in the deployed page’s data.json. If a feed fails, the build warns and uses committed closes for that firm. The filing history and memo stay unchanged.

The trade list converts the engine’s `dn_per_dollar` to dollars of value to common holders per $100 transacted using the period’s diluted share count and closing coin price. This measures a change in net asset backing, not a cash distribution or a market return.

## Strategy since 2020

The history page (`site/history.html`) is generated locally and on Pages by `python -m dat.history_site`. Open it after the build. It joins the earlier disclosures to the weekly rows from May 31, 2026. Each year groups disclosures by filing date and quarter balances by period end.

- [Filing index](../data/history_sources.csv) covers Strategy’s 8-Ks from July 2020 through May 2026 and the 10-Qs and 10-Ks from the June 2020 baseline through September 2026. The source IDs are stable parser keys. Append future quarterly reports with new IDs.
- [Quarterly balances](../data/history_quarters.csv) use BTC units and cash and equivalents on the balance sheet. [Cash flows](../data/history_cash.csv) cover financing and digital asset purchases and sales in signed USD. Use these for totals. The reader checks financing against the filed subtotal before subtracting prior year-to-date amounts. It combines convertible debt and equity classifications and groups the 2026 other financing outflows with secured principal payments because the line labels change.
- [Disclosure detail](../data/history_events.csv) includes BTC purchases and sales, ATM sales, preferred offerings, borrowings, conversions and redemptions. Windows can overlap. The September 2021 cumulative BTC report includes August. The change column removes that overlap. Four differences larger than one BTC have a gap period and a quarterly source. The quarterly statements cover those purchases in aggregate. Individual trade dates and amounts remain incomplete. No pre-June 2026 per-share attribution is inferred from quarter-end cash.

Run `python -m dat.history` to rebuild the early CSVs from the indexed SEC documents. Raw documents are cached. Then run `python -m dat.history_site`. New weekly rows appear on the next site build. New quarterly formats require review of the statement labels and comparative periods.
