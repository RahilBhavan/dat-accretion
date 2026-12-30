# January study operations

The [December 28 protocol](research-protocol.md) governs inclusion, pricing, costs and reporting. January 1 is the readiness date. The first acceptance is eligible at midnight in New York on January 4, 2027. July 5 at midnight is exclusive. The last possible execution is July 7 under the scheduled calendar. Verify unexpected exchange closures manually. The six historical pilot cases and all December rehearsals stay outside the study.

## Run privately

Use Python 3.12 or newer on a Linux account with a persistent user manager, internet access and New York time zone data. From this checkout, run `PYTHON=.venv/bin/python ops/study/install.sh` once. It installs a versioned runtime, starts the collector and enables the local timer. Reinstall only after reviewing changes. Keep the installed interpreter and earlier runtimes. A new calculation version needs a separate sensitivity before changing any primary result.

```sh
systemctl --user list-timers dat-study.timer
journalctl --user -u dat-study.service -n 12
~/.local/bin/dat-study verify
cd ~/.local/share/dat-accretion/study-2027
less report.json
```

The machine needs to be online. The timer runs at 01:45, 07:45, 13:45, 18:45 and 22:45 UTC. Missed timers trigger a catch-up when possible. The collector stops fetching ten days after the sample window. Disable the timer then with `systemctl --user disable --now dat-study.timer`. A source failure exits nonzero. A desktop warning is best effort. Check `problems`, `pending` and `weeks_to_check` daily. Verify the two indexes, the latest complete prices and available free space before January 1. A missing week is a request to check EDGAR, never evidence that the issuer did nothing. Retry with `systemctl --user start dat-study.service`. Keep failures and raw records.

## Evidence and decisions

Each original SEC submission includes its exhibits. The index supplies UTC acceptance. The collector also keeps the latest pre-study quarterly or annual statement and new 10-Q, 10-K, amendment and selected prospectus documents. Check for other applicable supplements. Review every unclassified 8-K and parsing failure. An amendment, duplicate or correction never overwrites a first observation. For a genuine missed release, archive it and reconcile the classification before reporting totals.

The calendar uses the first 16:00 New York close strictly after acceptance, then midnight UTC ending that date. The next session supplies execution prices. Yahoo daily timestamps identify sessions, not the instant of execution. Only unadjusted USD closes observed at least 30 minutes after close qualify. CoinGecko requires an exact 00:00 UTC observation. A missing quote stays missing. The archive retains later price responses. A late discovery of a decision input after execution makes the signal indeterminate. No trade is submitted.

### Before the next session closes

For each eligible release, copy its review template to a private file. Use the accession shown in the report.

```sh
umask 077
cd ~/.local/share/dat-accretion/study-2027
jq --arg a "$ACCESSION" '.events[] | select(.accession==$a and .status=="eligible") | .review' report.json > "$ACCESSION.json"
```

Use contemporaneous evidence only. Supply the basic share range and its basis, additive awards, in-the-money warrant and conversion shares, residual debt and other preferred claims after conversion, reserve, outstanding STRC or BMNP share count, binding preference per share and decimal annual dividend rate. Use actual shares and USD. Exclude the target series from other preferences. Record conversion conditions, terms source and effective timestamp. Do not backfill from the next statement. Leave unverified terms unsubmitted. Missing terms remain indeterminate. Attach a source packet via `files.terms_source`, a path relative to the review file or an absolute path. To recover archived documents use `dat-study extract SHA256` with the digest from the report.

Run `dat-study review "$PWD/$ACCESSION.json"` after the decision and before execution to freeze the balance. Keep both depth fields unknown. The source files are archived with hashes. Keep this copy for the execution review.

### After execution

For the 10,000-share order, check authorization, cash, legal restrictions and both legs' executable depth separately. Daily volume or a closing quote cannot establish depth. Enter pass, fail or unknown for each. For every pass or fail, give the basis in `evidence` and the supporting file in `files`, using the check name as key. For depth record `depth_at` at the exact execution close. Repeat the review command with the original terms unchanged. The first execution review with matching frozen terms and source bytes is primary. A late first submission goes to revisions. Changes go to revisions. Check `balance_frozen` before use. Treat any retrospective reconstruction separately.

The report groups outcomes by issuer, including blocked and unresolved positive signals. A zero denominator has null bounds. Range endpoints correspond to lower and upper share counts. A range crossing the signal threshold is indeterminate. Primary and sensitivity paths use the same frozen balance and coin price. Strategy issues common to retire preferred, BitMine does the inverse. Costs apply to issuance and adverse moves on each leg. The report is provisional until the outstanding evidence and missed weeks have been reviewed.

## Recovery

Keep the archive and reports private. Each successful scheduled collection creates a checked same-device SQLite snapshot. For a restore drill, copy snapshot.sqlite as archive.sqlite into a fresh private directory, then run `dat-study verify --home /absolute/path/to/drill`. Compare report events and the issuer totals. Preserve the original archive and failed runs. A same-device copy cannot recover a lost drive. Never publish the archive, research packets, vendor messages or review materials with the public site.

## Automated checks and exceptions

Each collection now cross-checks the SEC index against the original filing header, including issuer, accession, form and acceptance instant. It reruns the holdings parser and matches supporting records by SHA-256. A separate quarter-end balance inside a weekly update stays in the archive. Each accepted price is checked against its original source response. The first complete decision packet is saved before the execution close. Historical cover-page shares, initial preference and historical dividend terms remain dated context. An archived packet alone cannot establish executable liquidity or legal authority.

The existing review instructions are a fallback. Check each event's verification details and the pending queue. Without an authenticated current balance, the signal remains indeterminate. Without verified execution evidence, an established positive signal remains unresolved unless a binding restriction blocks it. No live trades are placed. The December records are rehearsals excluded from the study.

### Optional authenticated inputs

No issuer, legal or depth provider was connected in the December installation. The collector accepts a local export from an independently trusted source for each role. It never creates a signer or endorses its own evidence. Under the study home, configure each trust/ROLE.allowed_signers file with the approved OpenSSH principal FIRM-ROLE and its independently verified public key. Keep signing keys off the collector. Supply incoming/ACCESSION/ROLE.json and a detached OpenSSH signature ROLE.json.sig over the exact bytes using namespace dat-study-ROLE. Protect these directories and publish completed files atomically. A valid signature establishes the source, not the truth of its statements.

All inputs carry firm, accession, filing_sha256, role, a source reference, basis equal to observed, and an offset-aware as_of. The following roles have distinct scopes.

- terms must arrive during the decision window. Its as_of matches the decision. Include the event period, binding_preference set to true, conversion_conditions, share_basis and all numeric fields from the review template. Use reserve plus separately reported USD cash for Strategy and the disclosed combined cash and marketable securities for BitMine. A filing discrepancy prevents automatic acceptance.
- controls covers the exact order at execution. Copy the two legs from verification.legs and supply boolean authorization, cash and legal determinations. False means a documented restriction. Omit a packet if any determination is unknown.
- depth covers that same execution instant. Each of common_depth and preferred_depth contains symbol, side, USD currency, complete and executable set to true, and levels as price and whole-share quantity pairs. Use distinct prices and non-overlapping executable quantities on the opposing book available to this order. The side field names the order direction. The verifier checks both quantities inside the adverse price limits, rounding the required common size up. Daily volume, isolated quotes and indicative liquidity do not qualify.

When the full set of checks is available, the system records a review. It preserves the first accepted inputs, their signatures and the trust configuration at acceptance. A later correction belongs in the separate review path. A missing or rejected feed creates an exception. Run dat-study collect after an urgent delivery if the next timer would be too late. Do not change the primary protocol to hide a gap.

## Separate retrospective run

Use Python 3.12 with the frozen source and input archive. Run `python -m dat.study_history /path/to/history /path/to/new-output` from the source root. The historical run reads the frozen weekly ledger and the supplied SEC records. It writes only replay.csv and summary.json in the chosen output directory. Its modeled orders do not enter the prospective database.
