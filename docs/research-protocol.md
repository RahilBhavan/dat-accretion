# Prospective financing study

Protocol dated December 28, 2026. The six historical release cases are exploratory. This document freezes a proposed rule before adding observations. It has no external preregistration.

## Question

For Strategy and BitMine, how often does a gross increase in net coins per diluted share survive the next session’s prices, issuance fees, slippage and a year of dividends? A company can increase this accounting measure while its common stock falls.

## Rules fixed before the holdout

Use the first 26 complete New York calendar weeks starting January 4, 2027. Include the first weekly holdings release per issuer and balance period accepted during those weeks. Keep a log of amendments and duplicate disclosures. A revision after the signal belongs in a separate sensitivity. Exclude SharpLink because it lacks the preferred leg.

Freeze the filing accession, UTC acceptance, original filing, raw price messages with source timestamps, currency, then-available basic shares, awards, warrants, conversion conditions, debt, reserve, preferred count and legally applicable preference. Archive the calculation version and input hashes. Retain future corrections separately. Do not refit earlier estimates to later counts. Where shares remain uncertain, carry a documented range. Mark an ambiguous signal indeterminate.

For each filing, wait until the first completed exchange close after acceptance and the end of the corresponding UTC crypto day. Record both timestamps and the later decision time. Try one paired order for 10,000 preferred shares at the next regular session close. Assume 1% issuance costs and 0.5% adverse movement per leg. Use 365 days of simple dividends at the then-disclosed annual rate, paid on newly issued preferred or saved on retired shares. Hold coin and balance inputs fixed between the decision and comparison, reprice both equity legs at execution and compare with no trade on the identical balance. Record legal restrictions and observed paired depth separately. If a binding preference, market depth, authorization, cash or another required input cannot be established, retain the event as unresolved. Never substitute an earlier quote or assume a full fill.

## Reporting

The denominator is all eligible positive gross signals, including blocked and unresolved orders. The numerator counts confirmed feasible full orders with strictly positive change after costs. Report numerator and denominator by issuer, counts of each exclusion, unresolved fraction and bounds treating unresolved results both ways. Show each trade’s basis points and the no-trade path. Report a sensitivity at zero and 90 days, and at half and twice the execution costs. Keep the primary endpoint unchanged. This small serially dependent sample supports descriptive results only.

## Historical pilot

Withdrawn from the site on 2027-01-02: it needs closes that no free source provides (decision P8). What it did:

The November 10 annual report and six subsequent releases use acceptance times from the [SEC submissions index](https://data.sec.gov/submissions/CIK0001829311.json), keyed to each accession in the [saved extract](../data/acceptance.csv). All six were accepted before the filing-day close. The pilot holds the November 4 basic count fixed except for reported buybacks, uses dated closes, assumes depth and keeps the $100 claim fixed. These simplifications exclude it from the prospective results. Rebuild with the site generator. The pilot CSV includes both price pairs, ETH, assumed claims, decision time and the no-trade comparison.
