# DAT Research public release

The stock screener opens at https://dat.rahilbhavan.com/. The sales calculator keeps its original index.html, issuer, model and period links. Weekly research, filings and downloads live under /weekly/. The coverage workbook lives under /coverage/ and the example verifier under /reserves/web/. Source repositories and SEC evidence remain external. The public site does not request pages, fonts, or data from GitHub Pages.

## Dashboard navigation

The shared header groups 24 destinations under Overview, Companies, Research, Models, Strategy and Methodology. The DAT logo returns to the stock screener. Companies also links to the screener with the selected ticker when available. Strategy includes the trade simulator and financing comparison. Models includes the Bitcoin purchase simulator.

The same sections appear inside Menu below 1000 CSS pixels. Escape closes the open section first, then the mobile menu. Keep the route list in check.cjs in sync with navigation.js. The browser check verifies keyboard access, section membership and the current link on each online page. The private workspace adds its own navigation locally.

## Rebuild the December 30, 2026 release

Use the archived public inputs from private/releases/dat-interface-1230/inputs.tar.gz. Its SHA-256 is 4a09ccd067b5c406a6f71a48b6779ca1419bb10b2c3369383cc44553e71b745e. Extract it in a fresh task folder on disk. With S set to that folder, run from the project root with Playwright available to Node.

```sh
python site-src/public/build.py "$S/base" "$S/weekly" "$S/tools" "$S/output"
node site-src/public/check.cjs "$S/output"
DAT_SITE="$S/output" node site-src/public/screener.cjs
```

The base is the verified market-home-1230 dashboard release. The weekly inputs came from the public dat-accretion release associated with main 21ff0d9, including generated filings, investor pages and closing data. The companion files came from the public strategy-preferred-coverage-model and treasury-proof-of-reserves releases. The offline download retains its original script policy. The release contains public material only. Keep deployment credentials, QA output and the parent directory outside the upload.

This deployment is a static snapshot. A GitHub Pages refresh alone no longer changes the screener. For the next data release, replace the weekly input directory with the new reviewed public staging output, including its generated HTML, models, CSVs, and JSON files. Review additions, removals and changed hashes against inputs.json before updating that manifest. Compare any changes to the weekly screener or navigation with the customized market.js and navigation.js here. The builder rejects unreviewed input changes and mismatches between embedded and downloadable market data. Preserve existing filing, data verification, design review and publication gates.

Deploy only the exact tested output directory to the personal dat-research project. Check the staged file list and hashes before promotion. After promotion, run both checks below.

```sh
python site-src/public/verify.py "$S/output" > "$S/verified.json"
LIVE=1 node site-src/public/screener.cjs
```

## Visual review

The DAT Research interface keeps its navy and brass identity under rahil-design. Archivo distinguishes titles from the Plex tabular figures. A dark price chart pairs the selected stock with its underlying asset. The directory filters company names and tickers locally. Long research entries share a reading column. Source tables retain their original units and horizontal scrolling on phones.

All online documents use the root navigation script and the same shell and interface styles. The screener sets the reference for body colors, typography, title scale and masthead dimensions. The check compares computed styles in both themes and rejects missing or duplicate headers. Scope tool-specific rules to their own view because the calculator, screener and demo reuse IDs. The portable demo remains a download with its original script policy.

The unified release is in private/releases/dat-shared-design-1230. Its public.tar.gz archive has SHA-256 c132934e0e3c9ae821fbbc4dfbec048c62e05d428786ed5c60e673d1a36f7a8b. The local release folder contains the input and output archives, browser logs, screen captures, deployment inventory and verified.json. Chromium checks covered 207 HTML files plus six research views at 1440 and 360 pixels. The screen captures cover 40 representative views at 1440, 390 and 320 pixels. The five-width live tests exercised stock selection, filters, CSV export, position scenarios and calculator links. These are automated checks and visual review by the coding agent. No human usability score was measured.

### Local accessibility revision

The output hash above identifies the earlier deployed archive. The current builder updates the archived fundamentals adapter and shared styles and script. It changes the output. Preserve the original review record. Before another release, follow the [data-permissions review](../../docs/data-permissions.md). Local browser success does not clear redistribution.

Run `node site-src/public/accessibility.cjs "$S/output"` with Playwright and axe-core 4.11.0 available. Set CHROMIUM to an installed executable if necessary. With DAT_LOCAL=1 the scan also checks the loopback workbench and historical replay. It fails on detected WCAG A and AA issues in the sampled states. The keyboard checks in check.cjs exercise a metric change and a horizontally scrollable table.

### Weekly detail and break-even calculator

The public builder applies the weekly changes to the verified archive. The root site directory represents a different version. Keep the archive and its input manifest unchanged. The weekly stylesheet loads only on the weekly index. The scenario fragment and script replace the archived calculator while retaining its rotation math, query parameters, and base filing. The drawing and URL both support preferred prices through $150, the break-even price at the maximum net mNAV of 1.5.

Run `node site-src/public/weekly.cjs "$S/output"` alongside the release checks. It exercises the linked chart and dates, missing filings, calculator, keyboard input, copying and reloading scenario links, and expanded tables at five widths. Browser clipboard calls are intercepted in the test.

### Site-wide interface and verification

The public builder appends workspace.css to the shared stylesheet and includes a local index in the navigation script before computing its integrity hash. Search uses public headings, symbols, filing dates, accession numbers and menu labels. Ctrl K or Command K opens it outside editable controls. Arrow keys move through the results. Escape returns to the underlying page. The offline import tool gets a separate inline stylesheet, with its scripts, original script policy and synthetic examples intact.

The two additional browser suites use local files and the same Node dependencies as the accessibility checks. Use DAT_CAPTURES with an existing directory outside the build to keep screenshots. The full scan opens each document, the default route and six research views at desktop and phone widths in each theme. The standalone download uses its own fixed appearance.

```sh
node site-src/public/workspace.cjs "$S/output"
node site-src/public/journeys.cjs "$S/output"
DAT_ALL=1 node site-src/public/accessibility.cjs "$S/output"
```

The ledger and filing filters operate on original rows and preserve source order. Calculator shortcuts use focus and scrolling so an edit stays in the current form. When updating the public inputs, verify the filing directory structure, public headings, coverage workbooks and research views against the index. The preferred study formats the threshold to eleven decimal places within the calculator's existing tolerance. The heat map uses darker endpoints for contrast without changing its values, pivot or scale.

### Research typography and chart detail

Source Serif 4 sets introductions and selected narrative paragraphs. IBM Plex Mono distinguishes short identifiers and dates. Both fonts come from the pinned weekly directory and retain their license files. Company guides separate filing and model actions without changing the destination URLs.

The screener shows closing prices and returns for the selected comparison window. The chart has its own range. Its date, series values and accessible slider text follow the same observation. Home moves to the zero-return baseline and End restores the last session. The screener suite checks both endpoints. The brass break-even value and button in the weekly calculator use the same threshold as the sliders.
