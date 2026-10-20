// Runs before the first paint (a blocking script in the head, same origin, so the CSP allows it):
// applies the remembered theme so a dark choice on a light system does not flash white.
try {
  var t = localStorage.getItem('theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) { /* storage blocked: follow the system */ }
