// Runs before the first paint (a blocking script in the head, same origin, so the CSP allows it):
// applies the remembered theme so a dark choice on a light system does not flash white.
// The choice is shared with the other tools on nicolasplaintools.com under 'npt-theme' ('seiji' = light,
// 'kon' = dark); the old 'theme' key ('light'/'dark') is still read for people who chose before that.
try {
  var s = localStorage.getItem('npt-theme') || localStorage.getItem('theme');
  var t = s === 'kon' || s === 'dark' ? 'dark' : s === 'seiji' || s === 'light' ? 'light' : '';
  if (t) document.documentElement.dataset.theme = t;
} catch (e) { /* storage blocked: follow the system */ }
