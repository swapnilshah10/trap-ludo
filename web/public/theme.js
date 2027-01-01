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
  // A button on a page in Hindi, Marathi or Gujarati opens the game in that language.
  var wanted = /[?&]lang=(en|hi|mr|gu)(&|$)/.exec(location.search);
  if (wanted) {
    try { localStorage.setItem('trap-ludo.language', wanted[1]); } catch (e) { /* storage is blocked */ }
    history.replaceState(null, '', location.pathname);
  }
  // The page comes with the start screen for a new visitor in English. Others
  // get their own screen from the app, so they do not see that one first.
  try {
    if (localStorage.getItem('trapludo.tutorial') || (localStorage.getItem('trap-ludo.language') || 'en') !== 'en') document.documentElement.dataset.known = '';
  } catch (e) { /* storage is blocked */ }
  // The first screen is there before the app. A tap on it is kept for the app,
  // see web/src/seo/earlyTap.ts.
  document.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest('[data-first] button');
    if (button) document.documentElement.dataset.tapped = button.textContent;
  });
  night.addEventListener('change', apply);
  window.addEventListener('theme-choice', apply);
  window.addEventListener('storage', apply); // chosen in another tab
})();
