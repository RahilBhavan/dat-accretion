// Weekly observations use the same CSV reader and calculations as a local import.
const weekly = readSeries('@WEEKLY@')
function loadWeekly() {
  revision++
  $('alert').hidden = true
  $('reset').hidden = false
  showSeries(weekly, false)
  $('mode').textContent = 'Weekly data · includes estimates'
}
$('weekly').onclick = loadWeekly
loadWeekly()
