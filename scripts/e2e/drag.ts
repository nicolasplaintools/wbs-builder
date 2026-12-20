// Browser cases (drag) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { t, eq, ok, type App } from './harness.js';

const rectOf = async (a: App, name: string) => {
  const b = (await a.node(name).locator('.n-rect').boundingBox())!;
  ok(b, `no box for ${name}`);
  return b;
};
type Box = { x: number; y: number; width: number; height: number };
const mid = (b: Box): [number, number] => [b.x + b.width / 2, b.y + b.height / 2];
const codeOf = async (a: App, name: string) =>
  (await a.labels()).find((l: string) => new RegExp(`^[\\d.]+(-A\\d+)? ${name}[ ,]`).test(l))?.split(' ')[0];
// the node panel narrows the canvas: a drag starts from the full width, as the cases were laid out
const closeNodePanel = async (a: App): Promise<void> => {
  if (await a.page.locator('#node').isVisible()) {
    await a.page.click('#node .side-close');
    await a.page.waitForTimeout(150); // the canvas has grown back
  }
};
// press on `from`, pass the drag threshold, glide to (x, y); `release: false` leaves the button down
async function dragTo(a: App, from: string, x: number, y: number,
  { release = true, steps = 10 }: { release?: boolean; steps?: number } = {}): Promise<void> {
  await closeNodePanel(a);
  const [fx, fy] = mid(await rectOf(a, from));
  await a.page.mouse.move(fx, fy);
  await a.page.mouse.down();
  await a.page.mouse.move(fx + 12, fy + 8, { steps: 3 });
  await a.page.mouse.move(x, y, { steps });
  if (release) {
    await a.page.mouse.up();
  }
}
const dragOnto = async (a: App, from: string, to: string, o?: { release?: boolean; steps?: number }) => {
  await closeNodePanel(a);
  return dragTo(a, from, ...mid(await rectOf(a, to)), o);
};
async function panBy(a: App, dx: number, dy: number): Promise<void> { // drag the empty canvas
  // The pointer must stay inside the window (Firefox drops moves outside it), so look for an empty spot to start from
  // whose end point is inside too.
  const [x, y] = await a.page.evaluate(([mx, my]) => {
    const w = innerWidth, h = innerHeight;
    for (let py = my > 0 ? 70 : h - 40; py > 60 && py < h; py += my > 0 ? 25 : -25) {
      for (let px = mx > 0 ? 20 : mx < 0 ? w - 20 : 700; px > 0 && px < w; px += mx > 0 ? 25 : mx < 0 ? -25 : 25) {
        const inside = px + mx > 0 && px + mx < w && py + my > 60 && py + my < h;
        if (inside && document.elementFromPoint(px, py)?.classList.contains('chart')) {
          return [px, py];
        }
      }
    }
    return [700, 760];
  }, [dx, dy]);
  await a.page.mouse.move(x, y);
  await a.page.mouse.down();
  await a.page.mouse.move(x + dx, y + dy, { steps: 6 });
  await a.page.mouse.up();
}
const undoEnabled = (a: App) => a.page.isEnabled('#undo');

await t('MOV-01 drop on a summary or planning package: last child, indicator shown before release', async (go) => {
  const a = await go();
  await dragOnto(a, 'Training', 'Design,', { release: false });
  ok(await a.page.locator('.drop-ind.ok').count() === 1, 'no drop indicator before release');
  await a.page.mouse.up();
  eq(await codeOf(a, 'Training'), '1.2.3', 'summary package');
  eq(await codeOf(a, 'Prototype'), '1.2.2', 'existing children keep their place');
  await dragOnto(a, 'Testing', 'Go live');
  eq(await codeOf(a, 'Go live'), '1.4.1', 'Go live moved up when Testing left');
  // eslint-disable-next-line sonarjs/no-hardcoded-ip -- a WBS code, not an address
  eq(await codeOf(a, 'Testing'), '1.4.1.1', 'Go live (a planning package) took Testing as its child');
});

await t('MOV-02 drop between two siblings inserts at that position', async (go) => {
  const a = await go();
  const v = await rectOf(a, 'Visual design');
  const p = await rectOf(a, 'Prototype');
  const [, y] = mid(p);
  await dragTo(a, 'Training', (v.x + v.width + p.x) / 2, y); // the gap between them
  eq(await codeOf(a, 'Training'), '1.2.2');
  eq(await codeOf(a, 'Prototype'), '1.2.3');
  eq(await codeOf(a, 'Visual design'), '1.2.1');
  // before the first sibling: the gap to its left, with source and target away from the edges where the canvas
  // scrolls by itself
  await panBy(a, 70, 0);
  const g = await rectOf(a, 'User research');
  await dragTo(a, 'Front end', g.x - 10, mid(g)[1]);
  eq(await codeOf(a, 'Front end'), '1.1.1');
  eq(await codeOf(a, 'User research'), '1.1.2');
});

await t('MOV-03 drop on itself or back on the same spot: no change, no undo entry', async (go) => {
  const a = await go();
  const before = await a.labels();
  const r = await rectOf(a, 'Prototype');
  await dragTo(a, 'Prototype', ...mid(r)); // onto itself
  eq(await a.labels(), before);
  ok(!(await undoEnabled(a)), 'undo entry after dropping on itself');
  const v = await rectOf(a, 'Visual design');
  await dragTo(a, 'Prototype', (v.x + v.width + r.x) / 2, mid(r)[1]); // into the gap it already sits in
  eq(await a.labels(), before);
  ok(!(await undoEnabled(a)), 'undo entry after dropping back in place');
});

await t('MOV-04/06 drop into a descendant or on an activity is refused visibly, tree unchanged', async (go) => {
  const a = await go();
  const before = await a.labels();
  await dragOnto(a, 'Build,', 'Front end', { release: false });
  ok(await a.page.locator('.drop-ind.bad').count() === 1, 'no refusal indicator');
  ok(await a.page.locator('.drag-tip').isVisible(), 'no reason shown while dragging');
  await a.page.mouse.up();
  ok(await a.page.locator('#message').isVisible(), 'no message after the refused drop');
  eq(await a.labels(), before, 'descendant');
  await a.page.mouse.click(5, 5);
  await dragOnto(a, 'Training', 'Design home page');
  eq(await a.labels(), before, 'activity');
  ok(!(await undoEnabled(a)), 'undo entry after refused drops');
});

await t('MOV-05 the root is not draggable: it pans the view and moves nothing', async (go) => {
  const a = await go();
  const before = await a.labels();
  const r = await rectOf(a, 'Website');
  await dragTo(a, 'Website', mid(r)[0] + 150, mid(r)[1] + 120);
  eq(await a.labels(), before);
  ok(!(await undoEnabled(a)), 'undo entry');
  const after = await rectOf(a, 'Website');
  ok(Math.abs(after.x - r.x) > 100, 'the view did not pan');
});

await t('MOV-07 drop on a collapsed node: becomes its child, stays collapsed, badge counts it', async (go) => {
  const a = await go();
  await a.page.locator('[data-chevron]').nth(2).click({ force: true }); // Design
  const design = a.node('Design,');
  eq(await design.getAttribute('aria-expanded'), 'false');
  const badge = async () => a.page.locator('[data-chevron]').nth(2).textContent();
  const was = Number((await badge())!.replace('+', ''));
  await dragOnto(a, 'Training', 'Design,');
  eq(await a.node('Design,').getAttribute('aria-expanded'), 'false', 'expanded by the drop');
  eq(Number((await badge())!.replace('+', '')), was + 1, 'badge count');
  ok(!(await a.labels()).some((l) => /Training/.test(l)), 'Training should be hidden inside Design');
  eq(await a.page.locator('.node.sel').count(), 1, 'the selection is lost');
  eq(await a.page.locator('.node.sel').getAttribute('aria-label').then((l) => /Design[ ,]/.test(l ?? '')), true,
    'the hidden node should leave the selection on its new parent');
  await a.page.keyboard.press('ArrowLeft');
  await a.page.keyboard.press('ArrowRight');
  eq(a.errors, [], 'page error from the arrow keys');
});

await t('MOV-08 dragging to the edge scrolls the canvas; a target that was off-screen takes the drop', async (go) => {
  const a = await go();
  for (let i = 0; i < 3; i++) {
    await a.page.click('#zoom-in');
  }
  await panBy(a, 500, 500); // bring Design into view; Launch is far off to the right
  await a.page.waitForTimeout(300);
  const vp = a.page.viewportSize()!;
  const inView = async (name: string) => {
    const b = await a.node(name).locator('.n-rect').boundingBox().catch(() => null);
    return !!b && b.x > 0 && b.x + b.width < vp.width && b.y > 0 && b.y + b.height < vp.height;
  };
  ok(await inView('Design,'), 'Design should be on screen');
  ok(!(await inView('Launch')), 'Launch should start off-screen');
  await dragTo(a, 'Design,', vp.width - 10, 400, { release: false });
  for (let i = 0; i < 80 && !(await inView('Launch')); i++) {
    await a.page.waitForTimeout(100);
  }
  ok(await inView('Launch'), 'the canvas did not scroll to Launch');
  await a.page.mouse.move(...mid(await rectOf(a, 'Launch')), { steps: 5 });
  await a.page.mouse.up();
  eq(await codeOf(a, 'Design'), '1.3.4', 'Design is the last child of Launch, which moved up to 1.3');
});

await t('MOV-09/10 Escape, or releasing outside the canvas, cancels: node back in place', async (go) => {
  const a = await go();
  const before = await a.labels();
  await dragOnto(a, 'Training', 'Design,', { release: false });
  await a.page.keyboard.press('Escape');
  await a.page.mouse.up();
  eq(await a.labels(), before, 'Escape');
  ok(!(await undoEnabled(a)), 'undo entry after Escape');
  ok(await a.page.locator('.drop-ind').count() === 0, 'indicator left behind');
  const tb = (await a.page.locator('.toolbar, header, #toolbar').first().boundingBox())!;
  await dragOnto(a, 'Training', 'Design,', { release: false });
  await a.page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 6 });
  await a.page.mouse.up();
  eq(await a.labels(), before, 'released over the toolbar');
  await dragOnto(a, 'Training', 'Design,', { release: false });
  await a.page.mouse.move(a.page.viewportSize()!.width - 1, 5, { steps: 6 });
  await a.page.mouse.move(a.page.viewportSize()!.width + 40, -30);
  await a.page.mouse.up();
  eq(await a.labels(), before, 'released outside the window');
});

await t('MOV-11 drag at 10% and 400% zoom: the drop lands on what the pointer is over', async (go) => {
  const a = await go();
  for (let i = 0; i < 40; i++) {
    await a.page.click('#zoom-out');
  }
  await dragOnto(a, 'Training', 'Design,');
  eq(await codeOf(a, 'Training'), '1.2.3', '10%');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Escape'); // nothing selected: no node panel narrows the canvas while panning
  await a.page.click('#zoom-reset');
  for (let i = 0; i < 60; i++) {
    await a.page.click('#zoom-in');
  }
  await panBy(a, 0, 400);
  await panBy(a, 0, 400);
  await panBy(a, 0, 400);
  await panBy(a, 0, 400); // the project and its children on screen
  await a.page.waitForTimeout(300);
  eq(await a.page.textContent('#zoom-reset'), '400%');
  const names = await a.names();
  ok(names.some((n) => n.startsWith('Website')), 'root not found');
  await panBy(a, -600, 0); // the project at the left edge, Build at the right
  await dragOnto(a, 'Build', 'Website');
  eq(await codeOf(a, 'Build'), '1.4', '400%: dropped on the project, Build is now its last child');
  eq(await codeOf(a, 'Launch'), '1.3');
});

await t('MOV-15 right- and middle-button drags do not move nodes', async (go) => {
  const a = await go();
  const before = await a.labels();
  for (const button of ['right', 'middle'] as const) {
    const [fx, fy] = mid(await rectOf(a, 'Training'));
    const [tx, ty] = mid(await rectOf(a, 'Design,'));
    await a.page.mouse.move(fx, fy);
    await a.page.mouse.down({ button });
    await a.page.mouse.move(tx, ty, { steps: 8 });
    await a.page.mouse.up({ button });
    await a.page.keyboard.press('Escape');
  }
  eq(await a.labels(), before);
  ok(!(await undoEnabled(a)), 'undo entry');
});
