'use strict';
(function theme() {
  const btn = document.getElementById('theme'), root = document.documentElement, media = matchMedia('(prefers-color-scheme: dark)');
  const dark = () => root.dataset.theme ? root.dataset.theme === 'dark' : media.matches;
  const label = () => {
    root.classList.toggle('is-dark', dark());
    btn.setAttribute('aria-label', dark() ? 'Switch to light theme' : 'Switch to dark theme');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  };
  label();
  media.addEventListener('change', label);
  btn.onclick = () => { root.dataset.theme = dark() ? 'light' : 'dark'; try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { /* private mode: the choice lasts this visit */ } label(); };
})();
