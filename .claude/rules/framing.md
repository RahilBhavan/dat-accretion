# Framing: page and memo language

The biggest reputational risk is reading as a verdict. Applies to site/, the memo, README, PR
text, and commit messages.

- State each action's per-share effect at disclosed prices and where break-even sits. Never say
  whether a decision was right, smart, or costly.
- No price targets, forecasts, or investment language (buy, sell, undervalued, opportunity).
- Call the metric "Strategy's own net coins per share definition, applied to all three firms."
- Headlines never carry a verdict. The page h1 says what is measured, in plain words: what each week's filings did to coins
  per share (decided 2026-12-25, M45). Beside it on the first screen, one row per firm gives the latest filed week's effect
  and the preferred stock's close against its break-even ("STRC closed at $Y. The rotation adds below $X."). The week's
  headline states what the firm filed ("Strategy sold $X of common stock and retired $Y of STRC preferred for $Z."),
  generated from actions.csv, with no adjective. The memo title is figures only: "At
  net mNAV m, Strategy's STRC rotation adds net sats per share while STRC trades below $X; ..."
  (decided 2026-10-08, after the reader test).
- Plain words, active voice, no adjectives on numbers, no em dashes.
- Graphics follow Tufte (decided 2026-10-13, after outside feedback): the mechanism comes before the formulas,
  drawn with toy numbers labeled "Illustration" and the filed figures beside it. Panels a reader compares share
  one scale. Bars start at zero. Labels sit on the data. Page figures use Proofline's ink, citrus and grays (M46):
  citrus fills a mark, always with an ink edge, and never means good. Firms are told apart by shape and name, not hue. Memo figures keep one accent and grays. No shadows.
  Exception (decided 2026-10-14): the isometric balance in the mechanism section is an illustration, not a data
  graphic, so it keeps its framed card and shading; it is labeled "Illustration" and its numbers come from the method's formulas.
- The Playbook (`site/playbook.html`, decided 2026-12-26, M53) is the one place for hypotheticals. Every result there says
  "hypothetical" or names the filed deal it opens on, assumptions are named, and the copy states what a trade does to net
  coins per share and its tradeoffs. It never says what a firm or an investor should do, and gives no score or grade.
  Filed pages and the memo carry no hypotheticals beyond the labeled illustration.
- Fallbacks get labeled on the page: levels anchored to Strategy's published figure, first-order
  values, BMNP terms taken from the offering release.
