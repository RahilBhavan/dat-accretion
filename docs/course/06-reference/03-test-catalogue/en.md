# Test Catalogue

> Every test in `tests/`, one line each: what it guards against.

**Type:** Reference
**Files:** `tests/test_*.py` (15 files), `.claude/rules/method.md` (Test anchors)
**Prerequisites:** None
**Time:** ~20 minutes

## How to Run

The suite runs offline. Tests that read `data/*.csv` use the committed files; `tests/test_build_site.py` builds the site from cached releases ("offline: cached releases only", its fixture says); every other test builds its input from snippets that copy the filings' wording.

```
.venv/bin/python -m pytest -q --collect-only -q
```

```
tests/test_balances.py: 14
tests/test_build_site.py: 20
tests/test_check.py: 6
tests/test_edgar.py: 3
tests/test_engine.py: 17
tests/test_figures.py: 2
tests/test_filings.py: 6
tests/test_memo.py: 10
tests/test_parse_bmnr.py: 22
tests/test_parse_mstr.py: 33
tests/test_parse_sbet.py: 19
tests/test_prices.py: 5
tests/test_refresh.py: 6
tests/test_snapshot_kpi.py: 5
tests/test_social.py: 2
```

That is 170 collected tests (counts include each parameter case). The full run:

```
.venv/bin/python -m pytest -q
........................................................................ [ 42%]
........................................................................ [ 84%]
..........................                                               [100%]
170 passed in 0.68s
```

Run one file with `.venv/bin/python -m pytest -q tests/test_engine.py`, or one test with `-k strc_anchor`. `.github/workflows/ci.yml` runs the same suite (`python -m pytest -q tests`) as the `tests` check that protects `main` (decision P4), and `refresh.yml` runs it again before each weekly merge. A **fixture** here is plain test input; a **parameterized** test runs once per listed case.

## test_balances.py

| test | guards against |
|---|---|
| `test_matches_api` (4 cases) | the rebuild of Strategy's net sats per share, net reserve, amplification and mNAV drifting past 0.5% of the API snapshot of 2026-09-25T16:19:32Z (decision R2) |
| `test_only_2030a_itm` | any convert other than the 2030A note ($149.77) counted in S at $158.93 |
| `test_2028_flips_at_190` | the in-the-money flip not moving $1,010M from D to S at $190 (decision R3) |
| `test_pref_roll_both_directions` | preferred notional rolling the wrong way from the 6/30 anchor, before or after it |
| `test_class_a_roll_direction` | class A shares rolling the wrong way from the 7/24 cover count |
| `test_reserve_check_pass_fail_and_kinds` | the R check picking the wrong kind (reserve vs R), tolerance or verdict (decision S4) |
| `test_bmnr_flows_unexplained` | wrong unexplained ΔR for BitMine, the input to its share estimate |
| `test_bmnr_basic_scales_to_anchor_then_accumulates` | BitMine S not landing on the 7/09 anchor exactly, or negative cash adding shares (decision B3) |
| `test_bmnr_buyback_in_anchor_week_raises` | a buyback in the anchor week being rolled without a split |
| `test_bmnr_follow_on_bmnp_sale_raises` | a second BMNP `issue_pref` row building on, when q = close/100 no longer holds after a follow-on sale (decision B10) |
| `test_quarter_end_row_rolls_r_by_filed_flows` | the 9/30 holdings-only row taking R from anywhere but the 9/27 R plus the filed flows dated after it, or 6/30 not being carried (decision S15) |

## test_build_site.py

| test | guards against |
|---|---|
| `test_headline_break_even_is_100_m` | a headline whose break-even is not $100 × m, or a SharpLink headline with a break-even or an em dash |
| `test_title_is_memo_title` | the page's h1 differing from the memo's title (decision M12) |
| `test_headline_gap` | a headline row's `gap` in `data.json` that is not preferred close minus break-even, or a gap on SharpLink's row (the page's by-week tooltips compute the same gap per week) |
| `test_every_map_point_links_to_a_filing` | a map dot without an `https://www.sec.gov/` link, or SharpLink missing its 4 dates |
| `test_bars_sum_to_observed` | bars plus price plus itm_flip not summing to the observed change within $1 |
| `test_totals_sum_to_observed` | a firm's totals since its anchor week not summing to the observed change within $1 (decision M13) |
| `test_deterministic_apart_from_generated_at` | two builds of the same data differing |
| `test_excluded_holdings_0921` | the page's sentence on BitMine's excluded BTC and stakes misreading the 9/21 release (decision B1) |
| `test_excluded_holdings_missing_is_omitted` | a crash when the holdings sentence or cached release is missing |
| `test_dollars_moved_excludes_carry` | carry rows counted as dollars moved (MSTR 9/20: $249.7M) |
| `test_est_issuance_in_issue_common_and_flagged` | BitMine's estimated issuance missing from its issue bar (9/20: 6,583,230) |
| `test_bad_check_json_is_not_yet_run` (3 cases) | an empty, non-JSON or non-object `check.json` breaking the build (decision O2) |
| `test_every_note_has_a_group` | a page caveat without one of the three groups (estimate, coverage, convention) |
| `test_title_states_break_even_figures` | a title that drops the break-even prices or net mNAV, or picks up counts or an em dash (framing.md) |
| `test_worked_example_traces_to_its_row` | the worked example drifting from its filed 7/26 row: $25.0M paid, $3.893M to common as filed |
| `test_eth_per_share_weekly_line` | BitMine's ETH per share panel missing a stated week, a point that is not 1,000 × ETH held ÷ basic shares, or a point without its release link (decision M38) |
| `test_eth_per_share_filed_checks` | the filed checks drifting from the 10-Q: 9.3451 at 5/31, 9.5192 to 9.5653 at the 7/09 cover count, and the 7/12 week not set to that count |
| `test_eth_per_share_error_and_note` | the printed error drifting from the unscaled rebuild of the 7/09 count (601,675,391 vs 603,226,394 filed, −0.257%), or a note that drops it, the staking bias, or picks up an em dash |

## test_check.py

| test | guards against |
|---|---|
| `test_all_pass_exit_0_and_shape` | a wrong `check.json` shape or exit code on success |
| `test_one_failure_fails` | one failed check not failing the run |
| `test_network_error_is_a_failure_not_a_skip` | a network error counted as a skip (decision A5) |
| `test_no_checks_is_not_a_pass` | an empty run reported as a pass |
| `test_residuals_offline_all_pass` | a committed in-scope Strategy week failing the residual test |
| `test_crash_still_writes_fail_record` | a crash leaving no `check.json` |

## test_edgar.py

| test | guards against |
|---|---|
| `test_retries_503_then_succeeds` | a 503 or 429 failing without a retry (decision O6) |
| `test_gives_up_after_backoff` | retrying forever |
| `test_404_fails_at_once` | retrying errors that are not transient |

## test_engine.py

| test | guards against |
|---|---|
| `test_strc_anchor` | the Bitcoin Magazine STRC week not giving $3,895,000 to the dollar (decision A7) |
| `test_zero_at_par` (6 cases) | any formula non-zero at m = 1 and q = 1 |
| `test_rotations_zero_at_m_eq_q` (5 cases) | either rotation non-zero at m = q, or the wrong sign off the line |
| `test_first_order_matches_exact` (2 cases) | first order more than 1% from the exact recompute for an action under 1% of market cap (decision R8) |
| `test_identity_two_weeks` | attribution rows in the wrong order or not summing to observed Δn (decision A1) |
| `test_residual_test` | the <5% / rounding / FAIL verdicts on an 8/30-like week (decision A3) |
| `test_states_unknown_firm_raises` | a firm `states()` does not name being built as SharpLink (decision A9) |

## test_memo.py

| test | guards against |
|---|---|
| `test_main_writes_memo_with_computed_counts` | a memo title whose counts are not computed from `weekly.csv` (decision M4) |
| `test_stale_bias_fails` | a new BitMine week passing without a recomputed bias (decision M5) |
| `test_each_week_uses_its_own_bias` | a week judged by the latest bias instead of its own |
| `test_bias_that_flips_weeks_is_stated` | a bias that moves BitMine weeks across the line going unstated: the footnote must name every week where m × (1 − bias) is at or below q |
| `test_memo_leads_with_break_even_table` | the memo losing its answer-first layout: the break-even table sits right under the title |
| `test_bitmine_row_marked_when_its_week_flips_on_the_bias` | the table stating BitMine's side of the line without saying the S-estimate bias could flip that week |
| `test_map_has_equal_units_and_a_45_degree_diagonal` | a map whose axes use different units, so m = q is not a 45° line, or labels that print under 7pt |
| `test_memo_font_path_resolves_from_docs` | memo fonts that fail to load from `docs/` and fall back to a system font (decision M25) |
| `test_causes_match_site_totals_and_sum_to_observed` | a by-cause table that drifts from the page's totals or whose parts do not sum to the observed change |
| `test_memo_text_has_one_bias_wording_and_no_em_dash` | the S bias worded differently from the page notes, an em dash, or the rule restated after the counts |

## test_parse_bmnr.py

| test | guards against |
|---|---|
| `test_weekly_release` | misreading holdings, cash, acquired ETH, staking, yield or buyback in the 9/21 release shape |
| `test_early_cash_wording_and_pref_closing` | missing the June "total cash" wording or the BMNP closing ($273.8M net) |
| `test_no_holdings_skips` | a release without holdings being parsed instead of skipped |
| `test_unknown_near_variant_raises` (10 cases) | an unknown capital sentence passing silently (decision S11) |
| `test_date_before_prior_week_raises` | a release dated before the prior one |
| `test_dividends_prose_and_table` | missing a BMNP dividend in prose or in a payment table |
| `test_build_rows` | wrong usd, notes or dividend carry on BitMine rows (decision B6) |
| `test_ser_bmnr_reads_escaped_page_data` | failing to read the site's embedded data |
| `test_site_check_at_snapshot_week_and_age` | the site check off tolerance or accepting a stale snapshot (decision B9) |
| `test_no_staking_carry_rows` | staking booked as carry for BitMine (decision B2) |
| `test_holdings_change_without_acquired_raises` (2 cases) | a holdings change with no purchase sentence passing (decision B8) |
| `test_bmnp_price_context_is_known` | the 10/12 sentence "BMNP was issued at $80 and last closed at $99.53" stopping the parser or being read as a sale (decision B12) |

## test_parse_mstr.py

| test | guards against |
|---|---|
| `test_no_sale_week_with_buy_repurchase_and_reserve` | misreading the 9/21 8-K shape: buy, STRC retirement, carry, stated row |
| `test_atm_sale_week_and_btc_sale` | misreading ATM sales, a STRC issue and a BTC sale |
| `test_unknown_ticker_raises` | an unknown ticker or row label passing (decision S1) |
| `test_no_section_skips_but_trades_without_btc_raise` | trades without a BTC section being skipped |
| `test_stre_retirement_raises` | a STRE retirement converted at a guessed rate (decision S8) |
| `test_trade_table_under_renamed_heading_raises` | a renamed section hiding its table |
| `test_roll` | a 1-BTC miss passing unless listed, or a listed gap over 1 BTC passing (decision S3) |
| `test_dividend_carry_from_every_source` | missing a dividend paid from ATM, BTC-sale or reserve funds |
| `test_reserve_in_and_precision` | wrong `reserve_in` or precision; a capacity sentence read as a flow |
| `test_unknown_reserve_flow_raises` | a new inflow wording passing |
| `test_dividend_footnote_repeated_in_reserve_paragraph_counts_once` | one dividend booked twice |
| `test_unknown_reserve_outflow_raises` (14 cases) | outflow wordings outside the known phrases passing |
| `test_remaining_clause_does_not_borrow_amount` | "the remaining proceeds" taking another clause's amount |
| `test_sentence_split_keeps_numbers_and_abbreviations` | splitting "$5.04" and "U.S." (decision S12) |
| `test_hypothetical_or_negated_reserve_flow_raises` (2 cases) | "may use up to" or "did not use" read as a flow |
| `test_interest_income_carry` | interest earned on cash that funds a repurchase being missed as an inflow to R (10/05 8-K) |
| `test_roll_rebase_follows_stated_level` | a documented one-BTC rebase being applied when the gap is any other size, or later weeks not rolling from the stated level |
| `test_roll_rounding_follows_either_filing_pattern_but_not_a_drift` | a 1 BTC rounding miss stopping the run, or a repeated one passing (decision S15) |
| `test_split_period_repurchase_keeps_each_period_end` | a repurchase section split into two periods being dated to one week (decision S15) |
| `test_incorporated_exhibit_is_followed` | an 8-K whose tables sit in an incorporated Exhibit 99.1 being skipped (the week ending 10/11), or an exhibit without tables passing silently (decision S16) |

## test_parse_sbet.py

| test | guards against |
|---|---|
| `test_8k_0630_real_text` | misreading the 6/30 8-K's purchase, buyback, holdings parts and summaries |
| `test_q2_release_two_dates_and_cash` | missing a date or the 6/30 cash in the Q2 release |
| `test_direct_offering` | misreading the 6/23 offering (10,013,351 shares at $7.49) |
| `test_unknown_number_raises` (5 cases) | an unknown capital number passing |
| `test_parts_must_sum_to_total` | parts that don't sum to the total passing (decision L3) |
| `test_summary_without_detail_raises` | a summary booked with no detailed sentence |
| `test_equity_statement` | misreading the 10-Q equity statement, or an unknown row passing (decision L8) |
| `test_build_rows_per_filed_date` | rows on dates SharpLink did not file, or wrong carry (949, 156, 2,057 ETH) (decisions L1, L4) |
| `test_action_after_last_holdings_date_raises` | an action with no filed date to hold it |
| `test_site_check_staleness_is_against_own_last_filing` | the site check failing while SharpLink is silent (decision L10) |
| `test_later_10q_keeps_q2_net_proceeds_and_treasury_cost` | a Q3 10-Q overwriting Q2 figures (decision L9) |
| `test_non_capital_8k_is_skipped` (2 cases) | a 5.02 or 5.07 8-K stopping the refresh |
| `test_same_sentence_under_801_raises` (2 cases) | the same numbers under item 8.01 being skipped |

## test_prices.py

| test | guards against |
|---|---|
| `test_yahoo_rows_skip_null_and_use_close` | adjusted closes or null closes entering `prices.csv` (decision R9) |
| `test_yahoo_rows_drop_today_until_1630_local` | a live intraday price saved as a close |
| `test_gecko_rows_midnight_is_prior_day_close` | the 00:00 UTC point assigned to the wrong day |
| `test_close_on_or_before_weekend_uses_friday` | a weekend week not using Friday's close |
| `test_close_on_or_before_raises_past_7_days` | a close over 7 days old used silently |

## test_refresh.py

| test | guards against |
|---|---|
| `test_steps_order` | pipeline steps running out of order |
| `test_reanchor_watches_sharplink_after_its_q2_anchor` | SharpLink's next 10-Q not raising the reanchor alert (decision O4) |
| `test_reanchor_filter_keeps_only_periods_after_the_anchor` | the anchor's own 10-Q triggering the alert |
| `test_bmnr_s_bias_pin` | the BitMine S bias moving off 0.43% at 2026-09-20 (decision B5) |
| `test_bmnr_s_bias_zero_before_first_estimate` | a bias before the first estimated week |
| `test_newer_8k_text` | wrong text naming a newer 8-K than the repo holds |
| `test_nothing_held_exits_0` | a clean run listing a firm as held |
| `test_unreadable_filing_holds_that_firm_and_the_others_update` | one firm's unread filing stopping every firm (decision O15) |
| `test_nonzero_parser_exit_rolls_back_rows_it_already_wrote` | half-checked rows of a held firm being published |
| `test_held_bitmine_gets_its_staking_file_back` | a held BitMine keeping a broken staking.csv |
| `test_new_10q_holds_its_firm_until_a_person_reanchors` | a new 10-Q blocking the other firms, or being ignored |
| `test_rows_that_fail_the_balances_check_hold_only_their_firm` | rows that do not reconcile being blamed on the wrong firm |
| `test_model_failure_no_single_firm_explains_stops_the_run` | a shared failure being hidden as a hold |
| `test_a_source_that_is_down_stops_the_run_and_holds_nobody` | an outage being reported as an unread filing |
| `test_since_keeps_the_day_the_hold_started` | the hold's start date moving every day |
| `test_held_strategy_is_not_compared_with_the_live_api_and_the_page_says_so` | a held Strategy failing the check that gates the page, or not being labeled |

## test_snapshot_kpi.py

| test | guards against |
|---|---|
| `test_row` | a KPI row with wrong fields or order |
| `test_bad_net_sats` (3 cases) | a missing, zero or string value being saved |
| `test_save_appends` | overwriting instead of appending, or losing the raw JSON (decision P6) |

## test_social.py

| test | guards against |
|---|---|
| `test_main_writes_cards_and_posts` | cards whose figures differ from the page's totals and counts, a wrong replay frame count, or an em dash or banned word in any generated string (decision M15) |
| `test_usd_format` | dollar labels on the cards with the wrong rounding, sign or minus character |

## test_figures.py

| test | guards against |
|---|---|
| `test_figures_build_in_both_themes` | a course figure missing in light or dark, missing its alt text, carrying an em dash, or a week's parts that no longer sum to the observed change |
| `test_ruler_matches_engine_n` | the ruler figure computing a different n from the engine's weekly.csv |

## test_filings.py

| test | guards against |
|---|---|
| `test_tidy_drops_spacer_columns_and_folds_dollar_signs` | a restyled filing table keeping empty spacer cells or splitting `$` from its figure |
| `test_page_keeps_every_word_and_marks_filed_figures` | a restyled filing page dropping the filing's text, list bullets or images, or a filed figure without its mark and side note |
| `test_word_guard_raises_when_text_is_lost` | a restyled page that loses the filing's words being written without an error |
| `test_page_name_is_accession_and_document` | a restyled page file name that is not the accession number plus the document name |
| `test_rows_of_dashes_are_dimmed_not_dropped` | a table row of dashes (nothing sold) being dropped instead of dimmed |
| `test_share_price_split_multiplies_back_exactly` | a share-price split into coin price, coins per share and mNAV whose parts do not multiply back to the share move |

## Exercises

1. Run `.venv/bin/python -m pytest -q tests/test_engine.py -k strc_anchor -v` and read which assertion pins $3,895,000. Then compute (1/q − 1) × x with x = $24,998,000 and q = 24,998,000 / 28,893,000 by hand.
2. Add a parameter case to `test_unknown_reserve_outflow_raises` with a new outflow wording of your own and confirm it passes (the parser raises). If it fails, you found a gap.
3. Run the suite with the residual limit tightened from 5% to 1%, without editing any file: `.venv/bin/python -c "import dat.engine, pytest; dat.engine.LIMIT = 0.01; pytest.main(['-q', 'tests'])"`. One test fails (`test_residual_test`). `data/check.json` is gitignored, so run `.venv/bin/python check.py` first (needs network) or use the check.py output shown in lesson 03-03, and use it to explain why `test_residuals_offline_all_pass` still passes (hint: decision A3).
