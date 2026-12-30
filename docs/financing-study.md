# Financing after the filing

In a retrospective model of 26 weekly releases per issuer, Strategy had 24 positive signals before costs and all 24 stayed positive after costs. BitMine had 12 before costs and four stayed positive. All orders are synthetic. None of the 36 signals has verified execution evidence. A positive result means higher net coins per diluted share under the assumptions below.

The sample covers SEC acceptances from June 29 through December 27, 2026 in New York. We selected this window on December 29 after the historical data were available. For a filing with an additional quarter-end balance, we used the latest weekly balance once. The [filing list](../site/financing-filings.csv) identifies each original submission and the relevant timestamps. The [January study](research-protocol.md) has a separate sample and stricter evidence requirements.

## Trade assumptions

At the first regular exchange close after acceptance, compare the preferred close with $100 times the common market multiple. Use the completed UTC crypto day for the coin price. When STRC is below that threshold, model Strategy issuing common shares and retiring STRC. When BMNP is above it, model BitMine issuing BMNP and repurchasing common shares. Compare the next regular session’s two closing prices against holding the same balance and coin price.

Each synthetic order uses 10,000 preferred shares, a $100 claim, a 1% issuance fee and a 0.5% adverse price move on each leg. Hold annual dividends fixed for 365 days at 12% for STRC and 9.5% for BMNP. These rates are scenario assumptions based on [Strategy’s June 29 announcement](https://www.sec.gov/Archives/edgar/data/1050446/000119312526286871/mstr-20260629.htm) and [BitMine’s annual report](https://www.sec.gov/Archives/edgar/data/1829311/000162828026072846/bmnr-20260831.htm). The model credits avoided dividends and charges new dividends. It assumes full fills to isolate the arithmetic.

Removing dividends raised BitMine’s positive count to nine. Using 90 days gave eight. Doubling execution costs with a full year of dividends left two. Strategy’s count stayed at 24 across these scenarios. See the [aggregate results](../site/financing-study.json).

Some reconstructed share counts incorporate later disclosures. Neither those estimates nor daily prices establish executable depth, binding terms, authorization or settlement cash. These results describe modeled accounting changes, without a claim about returns, actual trades or future performance.

## Reproduce the study

Use the code and ledger at commit `2cb5d9895daba5529004ee568fd9b9ff659526c4`. From the repository root with Python 3.12, prepare a local directory with the two SEC submissions indexes named MSTR.json and BMNR.json and the indexed complete submissions named ACCESSION.txt. For each row, the complete submission is in the filing URL’s directory. Replace the document name with the hyphenated accession plus .txt. Verify the file against the SHA-256 in the filing list. The SEC indexes for [Strategy](https://data.sec.gov/submissions/CIK0001050446.json) and [BitMine](https://data.sec.gov/submissions/CIK0001829311.json) change over time. The release requires the corresponding acceptance records in filings.recent. Use the archived acceptance times if reconstructing this subset. Respect SEC fair access.

Run `python -m dat.study_history /absolute/path/to/inputs /absolute/path/to/output`. Compare summary.json with the published totals. Keep raw prices and evidence packets local. The output is separate from the January collector.
