// `?debug` in the address bar shows a live log of pointer events and errors, for diagnosing input problems.
export function enableDebug(svg, chart) {
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:8px;bottom:34px;z-index:99;margin:0;padding:6px 8px;max-width:48ch;max-height:40vh;overflow:auto;'
    + 'font:11px/1.35 monospace;background:#000c;color:#9f9;border-radius:6px;pointer-events:none';
  document.body.append(box);
  const lines = [];
  const log = (s) => { lines.push(s); if (lines.length > 14) lines.shift(); box.textContent = lines.join('\n'); };
  const desc = (e) => `${e.type} ${e.pointerType ?? ''}#${e.pointerId} btn=${e.button}/${e.buttons} on ${e.target.closest?.('[data-id]') ? 'node ' + e.target.closest('[data-id]').dataset.id : e.target.tagName}`;
  const stack = (e) => document.elementsFromPoint(e.clientX, e.clientY).slice(0, 5)
    .map((x) => `${x.tagName.toLowerCase()}${x.getAttribute('class') ? '.' + x.getAttribute('class').split(' ')[0] : ''}`).join(' > ');
  // the node box nearest to the pointer, so a press that misses can be compared with where the boxes really are
  const nearest = (e) => {
    let best = null;
    for (const g of svg.querySelectorAll('.node')) {
      const r = g.querySelector('.n-rect')?.getBoundingClientRect();
      if (!r) continue;
      const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
      const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
      const d = Math.hypot(dx, dy);
      if (!best || d < best.d) best = { d, name: g.querySelector('.name')?.textContent, r };
    }
    return best ? `nearest "${best.name}" ${Math.round(best.d)}px away, box ${Math.round(best.r.left)},${Math.round(best.r.top)} ${Math.round(best.r.width)}x${Math.round(best.r.height)}` : 'no nodes';
  };
  svg.addEventListener('pointerdown', (e) => log(`  ${nearest(e)}`), true);
  svg.addEventListener('pointerdown', (e) => log(`  at ${Math.round(e.clientX)},${Math.round(e.clientY)}: ${stack(e)}`), true);
  let moves = 0;
  for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'click', 'dragstart']) {
    svg.addEventListener(t, (e) => { moves = 0; log(desc(e) + ` dragging=${chart.dragging}`); }, true);
  }
  svg.addEventListener('pointermove', (e) => { if (e.buttons && ++moves % 10 === 1) log(`move#${e.pointerId} ${e.pointerType} x${moves} dragging=${chart.dragging}`); }, true);
  window.addEventListener('error', (e) => log('ERROR ' + e.message));
  window.addEventListener('unhandledrejection', (e) => log('REJECTED ' + e.reason));
  log(`debug on · input ${chart.rev ?? 'OLD'} · ${navigator.userAgent.replace(/\(.*?\)/, '').slice(0, 60)}`);
}
