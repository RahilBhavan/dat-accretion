# Reader test kit: the week-first page

For a test with three to five people on the page as redesigned on 2026-12-25. No person has tested it yet. This replaces the
question list in [`reader-test.md`](reader-test.md), which describes earlier first screens; its earlier results stay there.

## Before the session

- Recruit three to five people: at least one who reads filings, one journalist or researcher, and one who is comfortable with
  numbers but not finance. Nobody who has seen the page.
- Use the live page, https://rahilbhavan.github.io/dat-accretion/, on the reader's own device. At least one on a phone.
- Copy [`reader-test-sheet.csv`](reader-test-sheet.csv) to `private/` (gitignored). Use IDs such as R1. Keep names and contact
  details out of the repo.
- Just before each session, fill in the answer key below from the page. The figures change every week.

| answer key | copy from the page |
|---|---|
| Strategy's filed trades, in bp | |
| STRC close, and the price the rotation adds below | |
| BMNP close, and the price the rotation adds above | |
| What Strategy did in the latest week | |

## Script

Read the quoted lines as written. Don't explain a term until the session is over. If asked, say "What would you guess?"

**1. Opening**

> "I'm testing a web page, not you. Please think out loud. There are no right answers I'm hoping for, and I didn't come to
> defend it. May I write down what you say?"

**2. First screen, 60 seconds.** No scrolling. Then hide the page.

> 1. "What does this page measure?"
> 2. "Pick one company. What did the page tell you about it?"
> 3. "One column gave a price where a trade adds. Tell me what you remember about it."
> 4. "What does 'bp' mean here?"
> 5. "Did the page say any company did well or badly? Which words?"
> 6. "What confused you first?"
> 7. "From 1, unclear, to 5, clear: how well do you understand the page?"

**3. Tasks.** Give the page back. Read one at a time and time each. Stop at three minutes.

> A. "Find out what BitMine did in its latest filed week."
> B. "Open the SEC filing behind one of those numbers."
> C. "Go to an earlier week for Strategy, any week."
> D. "Find a week when STRC closed above its break-even price."
> E. "One rotation adds below its price and the other adds above. Why might that be?"

**4. Close**

> "What would you check before you trusted this page? Is there anything you expected and didn't find?"

## Scoring

Write the exact words first. Score after the session.

| item | pass |
|---|---|
| Purpose (1) | says coins per share, or coins behind a share, changing with the firms' trades |
| Condition (3) | pairs one preferred with the right side: STRC below, or BMNP above |
| bp (4) | a hundredth of a percent, or "a very small percent" |
| No verdict (5) | says no, or names no words that praise or fault a firm |
| Tasks A to D | done without help inside three minutes |
| Both directions (E) | says one firm retires preferred stock and the other sells it |

Targets, chosen in advance and not statistical proof: at least four in five readers pass Purpose, Condition, and tasks A and B; nobody
reads a verdict. With three or four readers, that means all of them; with five, all but one.

Task D has one answer through 2026-12-20: the week ending November 29. Check for new ones before the session.

## After

- Report counts and quotes, never percentages of three people.
- Fix what two or more readers hit. Then test the changed page with new readers.
- Add the anonymized result to `reader-test.md` with the date, commit and data date.
