# DAT Research portable edition

Open **DAT-Research.html** in a modern browser. The file includes the application, fonts, calculation notes and a synthetic dataset. No server, login or connection is required. Select a company and date to compare holdings growth with dilution. Move the price slider to see what a change in the token price would do to the common equity remaining after claims. Choose **Compare** for the same date across issuers. Change the raise, issue price and fee to see how an equity-funded token purchase changes net asset value per share. The break-even issue price is starting NAV per share divided by the fraction of proceeds left after fees. Expand the calculation notes to check the inputs. Historical rows remain available below the chart.

**Open data** accepts either a single report JSON exported from the terminal or a CSV with the exact headers in **Example CSV**. Imports replace the in-memory view. Opening another file or reloading clears the view. No request leaves this page. Files you download or print can contain imported data. Keep them private unless you have distribution rights. The original HTML stays unchanged.

## Inputs

Each CSV row represents one company on one calendar date. Use a single asset and a consistent share basis per company. All price and claim amounts are in USD. Use unformatted decimals, explicit zeros, and ISO dates. Do not combine a debt deduction with an already converted share denominator for the same instrument. Exclude unrelated operating assets. Use the same basis before and after splits. Enter an evidence reference in source. The page does not verify ownership, timing, or the accuracy of user inputs. A missing input, duplicate date or malformed file leaves the previous view intact.

**Synthetic example.** No private archive data is licensed for this example. The generator in the build module starts four fictitious issuers with different scale, funding and dilution assumptions, and applies twelve monthly observations. All names, prices, securities, observations and dates in the example illustrate calculations. None describe actual companies or market performance.

## Build and verify

Run `.venv/bin/python -m terminal.share DESTINATION` from the checkout with a new directory. Only the template, stylesheet, script, IBM Plex fonts, their licenses and the software license are included in the HTML. The ZIP also contains this guide and the example CSV. The renderer never queries the registry, any archive, account data or a network. Run `node terminal/share/check.cjs DESTINATION` with DAT_PLAYWRIGHT pointing to Playwright Core and DAT_CHROMIUM pointing to Chromium if needed.
