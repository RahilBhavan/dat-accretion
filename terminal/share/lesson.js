// All figures come from the selected series and cutoff, including imported rows.
function explainGrowth(first, last, label) {
  const jump = document.createElement('button')
  jump.id = 'try-issue'
  jump.textContent = 'Test a share issue'
  jump.onclick = () => {
    $('issuance').scrollIntoView({ block: 'start' })
    $('issue').focus({ preventScroll: true })
    $('issue').select()
  }
  $('subtitle').append(' ', jump)
  if (first === last || !first.units) return
  const holdings = change(first.units, last.units)
  const shares = change(first.shares, last.shares)
  const perShare = change(group(first), group(last))
  const note = document.createElement('p')
  note.className = 'lesson'
  note.textContent = label + ' · Holdings ' + pct(holdings) + ' / Diluted shares ' + pct(shares) +
    ' / Units per share ' + pct(perShare) + '. '
  if (holdings > 0 && perShare < 0)
    note.append('The share count grew faster than the holdings, so each share represents fewer tokens.')
  else if (holdings > 0 && perShare > 0)
    note.append('Holdings grew faster than the share count, so each share represents more tokens.')
  else
    note.append('Divide the tokens held by diluted shares at each date to check the change.')
  $('plot').after(note)
}
