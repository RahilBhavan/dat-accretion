# Capital map: who funds digital asset treasuries

Pages in `site/capital/`: an index, one page per company (10) and one per investor. They answer four questions from SEC
filings: who invested, at what price, what the banks were paid, and how each kind of investor can earn.

## Files

| file | from | built by |
|---|---|---|
| `data/capital/resale.csv` | selling-holder tables in nine resale prospectuses | `python -m dat.backers` |
| `data/capital/ownership.csv` | every structured Schedule 13D and 13G since 2025-05-01 | `python -m dat.backers` |
| `data/capital/f13_holders.csv`, `f13_totals.csv` | SEC bulk 13F data, six quarters to 2026-09-30 | `python -m dat.f13` |
| `data/capital/deals.csv`, `terms.csv`, `reasons.csv` | read by hand from filings, typed in `dat/deals.py` | `python -m dat.deals` |
| `site/capital/` | the CSVs above, offline | `python -m dat.capital` (pages.yml runs it; not committed) |

`dat/investors.py` groups legal vehicles into investor families and labels the kind of investor.

## What is checked

- **Resale tables** must add up to the total the prospectus registers, or the build raises. Six of nine match to the share.
  The other three carry a fixed, recorded difference: SharpLink +1,530,612 (footnote 17: Consensys's shares from the May 20,
  2025 offering), Solana Company +4 (after its November 14, 2025 supplement), BitMine +10,000 (0.02%, unexplained).
- **Deal terms and reasons** each carry a quote. The build raises unless the quote is in the cited filing word for word and
  the number is in the quote. This does not prove the quote was filed under the right field; that part is read by a person
  or a model.
- **13F** CUSIPs of a covered company that are not in the map raise. Restatements replace and new-holdings amendments add. The
  median of value ÷ shares matches the exchange closes in `data/prices.csv` within 0.5%.
- **Family merges** the name does not show carry the footnote that does (`BASIS` in `dat/investors.py`).
- **Meaning.** On 2026-12-26 a separate model read all 162 terms and 19 reasons against the filings and reported 16 problems
  (tiered fees shown as flat, one superseded figure, missing terms, over-broad statements). All were corrected.

## Limits

- Solana Company's September 2025 PIPE raised "approximately $508.7 million" in the closing 8-K and "$518.4 million" in the 2025
  10-K. The pages use the 10-K. The filings read do not explain the gap.
- A resale prospectus shows who could sell on its date. It is not a current holding, and counts can include warrants.
- 13Fs leave out short positions and swaps, and two managers can report the same shares. They come up to 45 days late.
- The deal list covers the main raises. It is not every financing, and Strategy's 144A note buyers are not named in filings.
- The filings do not say when PIPE buyers sold, so no page states an investor's profit.
- "Inferred" is this project's reading. Highbridge as SharpLink's June 2026 buyer rests on its warrant count (10,013,351) being
  the number sold, and on its 13G equalling its 13F shares plus those warrants on June 30 and September 30.

## People

Natural persons and family trusts in the resale tables are added up in one row per deal. A person is named only if they
filed a 13D or 13G on that company.

## Refreshing

By hand, once a quarter after the 13F deadline (mid-February, May, August, November): add the new SEC zip to `ZIPS` and the
quarter to `QUARTERS` in `dat/f13.py`, update `LAST` and `PREV` in `dat/capital.py`, then run the four commands. The weekday
refresh does not touch these files. The 13F zips are about 100 MB each and stay in `data/raw/13f/` (gitignored).
