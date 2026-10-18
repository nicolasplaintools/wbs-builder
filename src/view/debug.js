// `?debug` in the address bar shows a live log of pointer events and errors, for diagnosing input problems.
export function enableDebug(svg, chart) {
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:8px;bottom:34px;z-index:99;margin:0;padding:6px 8px;max-width:48ch;max-height:40vh;overflow:auto;'
    + 'font:11px/1.35 monospace;background:#000c;color:#9f9;border-radius:6px;pointer-events:none';
  document.body.append(box);
  const lines = [];
  const log = (s) => { lines.push(s); if (lines.length > 14) lines.shift(); box.textContent = lines.join('\n'); };
  const desc = (e) => `${e.type} ${e.pointerType ?? ''} btn=${e.button}/${e.buttons} on ${e.target.closest?.('[data-id]') ? 'node ' + e.target.closest('[data-id]').dataset.id : e.target.tagName}`;
  const stack = (e) => document.elementsFromPoint(e.clientX, e.clientY).slice(0, 5)
    .map((x) => `${x.tagName.toLowerCase()}${x.getAttribute('class') ? '.' + x.getAttribute('class').split(' ')[0] : ''}`).join(' > ');
  svg.addEventListener('pointerdown', (e) => log(`  at ${Math.round(e.clientX)},${Math.round(e.clientY)}: ${stack(e)}`), true);
  let moves = 0;
  for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'click', 'dragstart']) {
    svg.addEventListener(t, (e) => { moves = 0; log(desc(e) + ` dragging=${chart.dragging}`); }, true);
  }
  svg.addEventListener('pointermove', (e) => { if (e.buttons && ++moves % 10 === 1) log(`move x${moves} dragging=${chart.dragging}`); }, true);
  window.addEventListener('error', (e) => log('ERROR ' + e.message));
  window.addEventListener('unhandledrejection', (e) => log('REJECTED ' + e.reason));
  log(`debug on · ${navigator.userAgent.replace(/\(.*?\)/, '').slice(0, 60)}`);
}
