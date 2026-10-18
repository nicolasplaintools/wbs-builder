import { FileError, parseFile, toJson } from './io/file.js';
import { parseOutline } from './io/outline.js';
import { createAutosave, idbStore } from './io/autosave.js';
import { SAMPLE_OUTLINE } from './io/sample.js';
import { demoTree } from './io/demo.js';
import { History } from './model/commands.js';
import { collapseOneLevel, expandOneLevel, maxDepth, visibleDepth } from './model/levels.js';
import { node, setCollapsed } from './model/tree.js';
import { createChart, createMeasurer } from './view/chart.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;

// ---- theme ----
try {
  const saved = localStorage.getItem('theme');
  if (saved) root.dataset.theme = saved;
} catch {}
$('theme-toggle').addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
});

// ---- state ----
let tree = null;
let history = null;
let showActivities = true;
const measureText = createMeasurer();

const autosave = (() => {
  try {
    return createAutosave(idbStore(), {
      onSaved: (d) => { $('saved').textContent = `Saved in this browser ${d.toTimeString().slice(0, 5)}`; },
      onError: () => { $('saved').textContent = 'Autosave unavailable'; },
    });
  } catch {
    return null;
  }
})();

const chart = createChart($('canvas'), {
  measureText,
  onViewport: (vp) => { $('zoom-reset').textContent = `${Math.round(vp.scale * 100)}%`; styleGrid(vp); },
  onToggleCollapse: (id) => { setCollapsed(tree, id, !node(tree, id).collapsed); changed(); },
});

function styleGrid(vp) {
  const c = $('canvas').style;
  const step = 14 * vp.scale;
  c.backgroundSize = `${step}px ${step}px`;
  c.backgroundPosition = `${vp.tx}px ${vp.ty}px`;
}

function render() {
  chart.setTree(tree, { showActivities });
  $('levels').textContent = `Levels ${visibleDepth(tree)} of ${maxDepth(tree)}`;
}

function changed() {
  render();
  autosave?.schedule(tree);
}

function setTree(next, { fit = true } = {}) {
  tree = next;
  history = new History(tree);
  history.onChange(changed);
  render();
  if (fit) chart.fit();
}

function message(text, error = false) {
  const m = $('message');
  m.hidden = !text;
  m.textContent = text ?? '';
  m.classList.toggle('error', error);
}

// ---- files ----
function loadText(text, name = '') {
  const isJson = /\.json$/i.test(name) || text.trimStart().startsWith('{');
  try {
    if (isJson) setTree(parseFile(text));
    else {
      const { tree: parsed, errors } = parseOutline(text);
      if (!parsed) {
        const shown = errors.slice(0, 8).map((e) => `Line ${e.line}: ${e.message}`);
        if (errors.length > 8) shown.push(`…and ${errors.length - 8} more`);
        message(shown.join('\n'), true);
        return;
      }
      setTree(parsed);
    }
    message(null);
  } catch (e) {
    if (!(e instanceof FileError)) throw e;
    message(e.message, true);
  }
}

$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (f) loadText(await f.text(), f.name);
  e.target.value = '';
});
$('sample').addEventListener('click', () => loadText(SAMPLE_OUTLINE));
$('save').addEventListener('click', () => {
  const blob = new Blob([toJson(tree)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: `${node(tree, tree.rootId).name.replace(/[^\w.-]+/g, '-')}.wbs.json`,
  });
  a.click();
  URL.revokeObjectURL(a.href);
});

const canvas = $('canvas');
canvas.addEventListener('dragover', (e) => { e.preventDefault(); canvas.classList.add('dragover'); });
canvas.addEventListener('dragleave', () => canvas.classList.remove('dragover'));
canvas.addEventListener('drop', async (e) => {
  e.preventDefault();
  canvas.classList.remove('dragover');
  const f = e.dataTransfer.files[0];
  if (f) loadText(await f.text(), f.name);
});

// ---- toolbar ----
$('zoom-in').addEventListener('click', () => chart.zoomBy(1.25));
$('zoom-out').addEventListener('click', () => chart.zoomBy(0.8));
$('zoom-reset').addEventListener('click', () => chart.zoomTo(1));
$('fit').addEventListener('click', () => chart.fit());
$('collapse').addEventListener('click', () => { collapseOneLevel(tree); changed(); });
$('expand').addEventListener('click', () => { expandOneLevel(tree); changed(); });
$('show-activities').addEventListener('change', (e) => { showActivities = e.target.checked; render(); });

// ---- start ----
// Neither fonts nor IndexedDB may keep the app blank: give up waiting after a moment.
const within = (promise, ms) => Promise.race([Promise.resolve(promise), new Promise((r) => setTimeout(() => r(null), ms))]);

(async () => {
  const fontsReady = Promise.all(['400', '600'].map((w) => document.fonts.load(`${w} 13px "IBM Plex Sans Condensed"`))).catch(() => {});
  const demo = Number(new URLSearchParams(location.search).get('demo'));
  if (demo > 0) setTree(demoTree(demo));
  else {
    const restored = await within(autosave?.restore().catch(() => null), 1500);
    if (restored) {
      setTree(restored.tree);
      $('saved').textContent = `Restored from this browser ${restored.savedAt.toTimeString().slice(0, 5)}`;
    } else {
      loadText(SAMPLE_OUTLINE);
    }
  }
  // names wrap with the real font once it is loaded
  fontsReady.then(() => { if (tree) { render(); chart.fit(); } });
})();
