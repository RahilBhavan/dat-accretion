# Facts, Not Verdicts

> The page states what each action did to net coins per share and where break-even sits. It never says whether a decision was good.

**Type:** Concept
**Files:** `.claude/rules/framing.md`, `dat/build_site.py` (`sentence()`), `dat/memo.py` (`title()`, `closest()`), `docs/memo.md`, `tests/test_memo.py`
**Prerequisites:** 03-01
**Time:** ~30 minutes

## Learning Objectives

- Apply the framing rules to a sentence: facts at disclosed prices, no verdicts, no forecasts, no investment words, no adjectives on numbers
- Write a headline in the fixed form and compute its break-even price from m
- Explain why the memo title states counts (18 of 18, 0 of 15, 4 of 4) instead of a claim
- Describe the build guard in `dat/memo.py` that ties the BitMine count to its share-estimate bias

## The Problem

The numbers in this project describe decisions made by public companies. A sentence that grades one of those decisions turns a measurement into an opinion, and a reader who disagrees with the opinion will stop trusting the measurement. `framing.md` calls this "the biggest reputational risk".

There is a second trap. The build started from a hypothesis: that both firms' rotations add net coins per share. The data showed that held for Strategy and not for BitMine. A title written from the hypothesis would state something the data doesn't support. A title written as a reversal (for a made-up firm, "Firm X's rotation fails") would be a verdict. The project needed a form that states the result without either.

## The Concept

The rules in `.claude/rules/framing.md` apply to the site, the memo, the README, PR text and commit messages:

- State each action's per-share effect at disclosed prices and where break-even sits. Never say whether a decision was right, smart or costly.
- No price targets, forecasts or investment language: words such as buy, sell or opportunity, or saying a security trades below its worth.
- Call the metric "Strategy's own net coins per share definition, applied to all three firms."
- Headlines are figures only, in one form.
- Plain words, active voice, no adjectives on numbers, no em dashes.
- Label fallbacks on the page.

```mermaid
flowchart TD
  S[draft sentence] --> V{grades a decision?}
  V -->|yes| R1[restate as effect at disclosed price]
  V -->|no| F{forecast or investment word?}
  F -->|yes| R2[restate as a condition on a price]
  F -->|no| A{adjective on a number?}
  A -->|yes| R3[drop it, give the number]
  A -->|no| OK[ship]
  R1 --> S
  R2 --> S
  R3 --> S
```

A hypothetical example. Draft: "Firm X's buyback was a smart move that created huge value." Fact form: "Firm X's buyback at m = 0.90 added $12.0M of value to common at disclosed prices." The second sentence can be checked against the CSVs; the first can only be argued with.

A condition on a price is the tool for anything that sounds like a forecast. The headline doesn't say where STRC will trade. It says the rotation adds while STRC trades below $100 × m, which anyone can compare with the next close.

## Build It

### Step 1: The headline form

`dat/build_site.py` writes each headline from `data/weekly.csv`. Break-even is $100 × m:

```python
    return (f"At a net mNAV of {h['m']:.3f} (week ending {h['week_end']}), {f['name']}'s {f['pref']} rotation adds "
            f"net {f['unit']} per share while {f['pref']} trades {f['side']} ${h['break_even']:.2f}.")
```

```
.venv/bin/python -c "
from dat.build_site import build
for h in build('data')['headline']: print(h['sentence'])
" 2>/dev/null
```

```
At a net mNAV of 1.217 (week ending 2026-09-20), Strategy's STRC rotation adds net sats per share while STRC trades below $121.71.
At a net mNAV of 1.028 (week ending 2026-09-20), BitMine's BMNP rotation adds net ETH per share while BMNP trades above $102.81.
At a net mNAV of 0.809 (filed date 2026-08-03), SharpLink has no preferred, so no rotation line applies: issuing common adds net ETH per share while m is above 1 and buying back common adds while m is below 1.
```

`framing.md` wrote the form as "At today's net mNAV of m". The page says "week ending" and heads the section "Break-even, latest filed week": the figures come from the last filing, which can be days old. The screenshot review in PR #7 changed "today" to "latest filed week".

### Step 2: The title as figures, the counts in one sentence

The page's h1 and the memo's title are one function, `title()` in `dat/build_site.py`. It holds each rotation's break-even and no verdict (framing.md):

```
.venv/bin/python -c "
from dat.build_site import build, title
print(title(build('data')['headline']))
" 2>/dev/null
```

The counts sit below it, from `counts_sentence()` in the same module. Both preferreds are counted the same way, as weeks the close was below break-even:

```
.venv/bin/python -c "
from dat.balances import read
from dat.build_site import counts, counts_sentence
print(counts_sentence(counts(read('data/weekly.csv'))))
"
```

At v1 the title was the counts: 18 of 18 weeks on the adding side for Strategy, 0 of 15 for BitMine. "0 of 15" is a count. It stated that the hypothesis did not hold for BitMine without grading BitMine. The reader test of 2026-10-08 moved the break-even figures into the title.

### Step 3: The bias beside the count

BitMine's estimated share count carries an upward bias between filed counts (staked ETH costed as purchases). A higher S lowers n, which raises m by the same proportion. So a week that sits just above the line could sit below it once the bias is removed. `bias_flips()` in `dat/memo.py` finds those weeks, and `closest()` names them in the memo's footnote. Feed it a 2% bias:

```
.venv/bin/python -c "
from dat import memo
from dat.balances import read
rows = read('data/weekly.csv')
print(memo.bias_flips(rows, {w: 0.02 for w in memo.week_biases('data', rows)}))
"
```

```
['2026-07-12', '2026-07-26', '2026-08-23', '2026-10-11']
```

Each week is tested against its own bias, computed from `data/staking.csv`. A week already below the line is not a flip: its gap is real, not within the bias.

A BitMine week with no computed bias raises ("rerun dat.balances"), so the footnote can't go stale.

## Use It

- The page: the h1, the dek, the break-even table's condition column ("while STRC is below"), chart labels ("Strategy's rotation adds here (m > q)", "Rotation adds below 100%"), notes and the method section. The toy balance sheet carries the tag "Illustration, not filed figures". Bar colors name the kind of action (ink for common, one accent for preferred, grays for coins and carry), not whether it helped: there is no red or green.
- The memo: title, three paragraphs, the map, and the footnote from `closest()`.
- PR bodies and commit messages: PR #7 reports that every line of page copy was scanned against `framing.md`; PR #8 reports the same for the memo and methodology copy.

## Ship It

`docs/memo.md`, `docs/memo.html` and `docs/memo.pdf`, rebuilt by `refresh.yml`. The bias sentence and the counts are tested offline:

```
.venv/bin/python -m pytest -q tests/test_memo.py
```

## Decisions

```widget
decisions M1,M2,M3,M4,M5
```

## What Went Wrong

Build note #11: the build's starting hypothesis was that both rotations add. The data gave 18 of 18 for Strategy and 0 of 15 for BitMine, with BitMine's closest week 0.53% from the line, near the 0.43% bias. The title became counts and the footnote stated the margin. At first `dat/memo.py` failed the build if removing the bias would move a week across the line. Once weeks landed inside the bias, the footnote named them instead (decision M51). The bias is computed per week rather than hardcoded.

## Exercises

1. Write three sentences about a made-up Firm X that grade a decision, forecast a price, or put an adjective on a number. Rewrite each into the fact form with made-up figures for Firm X (an m, a q, a dollar amount), and run each rewrite through the flowchart above.
2. Compute the BMNP break-even for the week ending 2026-08-23 from `data/weekly.csv` and write that week's headline in the fixed form.
3. Change the bias in the Step 3 command to 0.006 and find the smallest value at which the guard fires. Compare it with the 0.53% margin of the 8/23 week.
