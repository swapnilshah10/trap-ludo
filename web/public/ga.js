// Google Analytics. A file of its own, like theme.js: the Content-Security-Policy
// allows no inline script. Only on the real site, and not for a European time
// zone, where it would need consent first.
(function () {
  var ID = 'G-ZG4TKJY9Q1';
  var zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* unknown */ }
  var europe = /^(Europe|Arctic)\/|^Atlantic\/(Azores|Canary|Faroe|Madeira|Reykjavik)$|^Asia\/(Famagusta|Nicosia)$/;
  if (location.hostname !== 'trapludo.in' || !zone || europe.test(zone)) return;
  // A room code lets anyone join that room, so it never leaves the site.
  var clean = function (url) { return url.replace(/^(https:\/\/trapludo\.in\/r\/)[^/?#]+/, '$1'); };
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  // The order matters: the tag heeds these two only if they come before 'js'.
  // No advertising: nothing is stored or sent for ads.
  window.gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  // For every event, and again when the app changes the address.
  var place = function () { window.gtag('set', { page_location: clean(location.href) }); };
  place();
  window.gtag('set', { page_referrer: clean(document.referrer) });
  window.gtag('js', new Date());
  window.gtag('config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
  ['pushState', 'replaceState'].forEach(function (name) {
    var change = history[name];
    history[name] = function () { change.apply(this, arguments); place(); };
  });
  window.addEventListener('popstate', place);
  var script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  document.head.appendChild(script);
})();
