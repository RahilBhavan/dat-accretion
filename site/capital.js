// design-owner: rahil-design, Proofline capital map. The static figure and filing links work without JS.
const historyFigure = document.querySelector('.history');
const range = historyFigure.querySelector('input');
const dates = Object.entries(JSON.parse(document.getElementById('closes').textContent));
const charts = historyFigure.querySelectorAll('svg');
const buttons = historyFigure.querySelectorAll('button');
const start = Date.parse(historyFigure.dataset.start);
const span = Date.parse(historyFigure.dataset.end) - start;
const fractions = dates.map(([day]) => (Date.parse(day) - start) / span);
const format = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeZone: 'UTC'});

function selectEvent(index) {
  buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  charts.forEach(svg => {
    svg.querySelector('.day').setAttribute('visibility', 'hidden');
    svg.querySelectorAll('.event').forEach((line, i) =>
      line.setAttribute('visibility', i === index ? 'visible' : 'hidden'));
  });
}

function showDay(index) {
  selectEvent(-1);
  range.value = index;
  const [day, close] = dates[index];
  const label = format.format(Date.parse(day)) + ' · $' + close.toFixed(close < 1 ? 3 : 2);
  range.setAttribute('aria-valuetext', label);
  historyFigure.querySelector('output').value = label;
  charts.forEach(svg => {
    const {left, right} = svg.dataset;
    const cursor = svg.querySelector('.day');
    cursor.setAttribute('transform', 'translate(' + (+left + fractions[index] * (right - left)) + ' 0)');
    cursor.setAttribute('visibility', 'visible');
  });
}

charts.forEach(svg => {
  function locate(event) {
    const x = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse()).x;
    const {left, right} = svg.dataset;
    const t = (x - left) / (right - left);
    if (t < fractions[0] || t > 1) return;
    let i = fractions.findIndex(f => f >= t);
    if (i > 0 && t - fractions[i - 1] < fractions[i] - t) i--;
    showDay(i);
  }
  svg.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse') locate(event);
  });
  svg.addEventListener('click', locate);
});
buttons.forEach((button, i) => button.addEventListener('click', () => {
  if (button.getAttribute('aria-pressed') === 'true') showDay(+range.value);
  else {
    // Anchor the slider to the last available close, even for weekend agreements.
    const session = dates.findLastIndex(([day]) => day <= button.dataset.date);
    if (session >= 0) showDay(session);
    selectEvent(i);
    historyFigure.querySelector('output').value = button.querySelector('span').textContent + ' · event';
  }
}));
range.addEventListener('input', () => showDay(+range.value));
historyFigure.querySelector('.scrub').hidden = false;
showDay(+range.value);
