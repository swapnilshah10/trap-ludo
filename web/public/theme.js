// Runs before the first paint, so that a dark screen never flashes white. It is
// a file of its own because the Content-Security-Policy allows no inline script.
// The choice is kept by web/src/ui/theme.ts, which fires "theme-choice".
(function () {
  var BARS = { light: '#e7ebee', dark: '#11181e' };
  var night = window.matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    var choice = null;
    try { choice = JSON.parse(localStorage.getItem('trapludo.theme')); } catch (e) { /* storage is blocked */ }
    var theme = choice === 'light' || choice === 'dark' ? choice : night.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    var bar = document.querySelector('meta[name=theme-color]');
    if (bar) bar.content = BARS[theme];
  }
  apply();
  night.addEventListener('change', apply);
  window.addEventListener('theme-choice', apply);
  window.addEventListener('storage', apply); // chosen in another tab
})();
