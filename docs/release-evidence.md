# Verifying a release

Run the Python tests, both JavaScript model suites and the rotation checks in CI. Rebuild the balance renderer and verify its tracked output. Run the normal done check against the final inputs. The receipt covers top-level calculation modules, the check runner and every CSV in the data tree, including capital data. It expires after 36 hours. This is an integrity check against mismatched builds. It provides no independent proof that the source reports are correct.

The Pages job verifies the receipt before building and checks the staged data again. An old receipt, even a passing one, blocks deployment until the existing snapshot workflow succeeds on the same inputs. Never change a receipt timestamp. Daily repricing is separately labeled. It requires a complete same-session equity and crypto set. The calendar covers May 25, 2026 through December 2027. Extend it from the [NYSE calendar](https://www.nyse.com/trade/hours-calendars) and check exceptional closures before using later data.

The weekly payload uses schema 2. Price date applies to common stock and coin. Preferred source distinguishes exchange closes, the initial BMNP issue and unavailable values. The issue is excluded from market comparisons. The weekly input preserves its original ratio. The diagnostics export covers attributed periods and records the filing URL and date, the modeled effect of filed actions, unexplained change and applicable control. The separate orders file reverses the disclosed trade sequence and keeps price and dilution revaluation fixed. No correction overwrites the filing of record.

## Timeliness observations

Run the following from the checkout with a private path outside Git when a manual check is needed.

    python -m dat.timeliness /path/to/private/observations.jsonl

This reads SEC submissions and the deployed dataset. It appends evidence locally and creates no schedule. The 63-day lookback includes all three firms’ 8-Ks and amendments. Classify weekly holdings releases against the source document before scoring. A first sighting bounds the time of publication from above. A missed observation remains unknown. A hold counts only when its public link identifies the accession. Review holds and their resolution by issuer. For eight consecutive weeks, every relevant Strategy and BitMine release needs a dated public sighting or named hold by the end of the next business day. Do not award credit for a green workflow alone.

A same-period amended anchor stops automatic progress for that issuer until reviewed. Keep the old evidence, reconcile changed or unchanged numbers, update the anchor inputs if needed, and record only the specific reviewed accession with supporting evidence. The scheduled change detector distinguishes ordinary daily appends from corrected, deleted or backfilled prices. Existing review and deployment approvals still apply.
