// Floating UI next to the selected node: the context toolbar (with inline delete confirmation)
// and the edit form. Positioned from chart.screenRect, so they follow zoom and pan.
import { subtreeSummary } from '../model/actions.js';
import { parseEffortInput } from '../model/effort.js';
import { NAME_MAX, canAddActivity, canAddElement, canSetRough, kind, node } from '../model/tree.js';
import { fmtTotal } from './format.js';

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

const NAME_HINT = {
  element: 'Deliverable, named with a noun (e.g. “User manual”)',
  activity: 'Action, verb + noun (e.g. “Design API”)',
};

export function createOverlays(container, chart, { getTree, onAddElement, onAddActivity, onApply, onDelete, onDiscardNew, onPrintBranch, isBarSuppressed = () => false }) {
  const bar = h('div', { class: 'ctx', role: 'toolbar', 'aria-label': 'Node actions' });
  const pop = h('form', { class: 'popover', 'aria-label': 'Edit node' });
  bar.hidden = true;
  pop.hidden = true;
  container.append(bar, pop);

  let mode = 'actions'; // 'actions' | 'confirm' | 'form'
  let forId = null;
  let barSig = '';

  const returnFocus = () => chart.focus();

  function place(elm, rect, { over = false, below = false } = {}) {
    const { w, h: ch } = chart.size;
    elm.hidden = false;
    const ew = elm.offsetWidth;
    const eh = elm.offsetHeight;
    const left = Math.max(4, Math.min(w - ew - 4, rect.x + rect.w / 2 - ew / 2));
    let top = over ? rect.y + rect.h / 2 - eh / 2 : below ? rect.y + rect.h + 8 : rect.y - eh - 8;
    if (!over && !below && top < 4) top = rect.y + rect.h + 14; // below, clear of the collapse chevron
    elm.style.left = `${left}px`;
    elm.style.top = `${Math.max(4, Math.min(ch - eh - 4, top))}px`;
  }

  function button(label, run, { danger = false, title } = {}) {
    const b = h('button', { type: 'button', ...(danger ? { class: 'danger' } : {}), ...(title ? { title } : {}) }, label);
    b.addEventListener('click', run);
    return b;
  }

  function buildActions(id) {
    const t = getTree();
    const els = [];
    if (canAddElement(t, id)) els.push(button('+ Package', () => onAddElement(id), { title: 'Add child package (Insert)' }));
    if (canAddActivity(t, id)) els.push(button('+ Activity', () => onAddActivity(id), { title: 'Add activity (Shift+Insert)' }));
    els.push(button('Edit', () => openForm(id), { title: 'Rename and edit effort (F2)' }));
    if (id !== t.rootId && node(t, id).type === 'element') els.push(button('Print branch', () => onPrintBranch(id), { title: 'Print this branch to PDF' }));
    if (id !== t.rootId) els.push(button('Delete', () => openConfirm(id), { danger: true, title: 'Delete (Delete)' }));
    bar.replaceChildren(...els);
  }

  function openConfirm(id) {
    const t = getTree();
    const { nodes, hours } = subtreeSummary(t, id);
    const { displayUnit, hoursPerDay } = t.settings;
    const text = h('span', { class: 'ctx-text' }, `Delete “${node(t, id).name}”? ${nodes} node${nodes === 1 ? '' : 's'}, ${fmtTotal(hours, displayUnit, hoursPerDay)} go with it.`);
    const yes = button('Delete', () => { mode = 'actions'; barSig = ''; onDelete(id); returnFocus(); }, { danger: true });
    const no = button('Cancel', () => { mode = 'actions'; barSig = ''; update(); returnFocus(); });
    bar.replaceChildren(text, yes, no);
    mode = 'confirm';
    forId = id;
    pop.hidden = true;
    update();
    yes.focus();
  }

  function effortRow(label, effort, defaultUnit) {
    const value = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', name: 'value', placeholder: '—', 'aria-label': `${label} value` });
    if (effort) value.value = String(effort.value);
    const unit = h('select', { name: 'unit', 'aria-label': `${label} unit` }, h('option', { value: 'pd' }, 'person-days'), h('option', { value: 'ph' }, 'person-hours'));
    unit.value = effort?.unit ?? defaultUnit;
    return { row: h('label', { class: 'row' }, h('span', {}, label), value, unit), value, unit };
  }

  // fresh: the node was just added; Escape or Cancel then removes it again (no undo entry), Enter keeps whatever name is there
  function openForm(id, { fresh = false } = {}) {
    const t = getTree();
    const n = node(t, id);
    const k = kind(t, id);
    const name = h('input', { type: 'text', name: 'name', placeholder: n.type === 'activity' ? NAME_HINT.activity : NAME_HINT.element, 'aria-label': 'Name', maxlength: String(NAME_MAX) });
    name.value = n.name;
    const rows = [h('label', { class: 'row' }, h('span', {}, 'Name'), name)];
    let effort = null;
    let rough = null; // a planning package may carry a rough top-down estimate
    if (n.type === 'activity') {
      effort = effortRow('Effort', n.effort, t.settings.displayUnit);
      rows.push(effort.row);
    } else if (canSetRough(t, id)) {
      rough = effortRow('Rough estimate', n.roughEffort, t.settings.displayUnit);
      rows.push(rough.row);
    }
    const problem = h('p', { class: 'form-error', role: 'alert', hidden: '' });
    const apply = h('button', { type: 'submit' }, 'Apply');
    const discard = () => { close(); if (fresh) onDiscardNew(id); };
    const cancel = button('Cancel', discard);
    pop.replaceChildren(...rows, problem, h('div', { class: 'actions' }, apply, cancel));
    pop.onsubmit = (e) => {
      e.preventDefault();
      const fields = { name: name.value };
      for (const [field, row] of [['effort', effort], ['rough', rough]]) {
        if (!row) continue;
        const parsed = parseEffortInput(row.value.value);
        if (parsed.error) { // refused inline: the form stays open and the stored value is untouched
          problem.textContent = parsed.error;
          problem.hidden = false;
          row.value.setAttribute('aria-invalid', 'true');
          row.value.focus();
          return;
        }
        fields[field] = parsed.value === null ? null : { value: parsed.value, unit: row.unit.value };
      }
      close();
      onApply(id, fields);
    };
    pop.onkeydown = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); discard(); }
    };
    mode = 'form';
    forId = id;
    bar.hidden = true;
    update();
    name.focus();
    name.select();
  }

  function close() {
    mode = 'actions';
    barSig = '';
    pop.hidden = true;
    update();
    returnFocus();
  }

  function update() {
    const id = chart.selected;
    if (id !== forId && mode !== 'actions') { mode = 'actions'; pop.hidden = true; barSig = ''; }
    forId = id;
    const rect = id && !chart.dragging && !chart.justDragged && chart.screenRect(id);
    if (!rect || (mode === 'actions' && isBarSuppressed())) { bar.hidden = true; pop.hidden = true; return; }
    const t = getTree();
    if (mode === 'form') { place(pop, rect, { over: true }); return; }
    if (mode === 'actions') {
      const sig = `${id}|${kind(t, id)}|${canAddElement(t, id)}|${canAddActivity(t, id)}`;
      if (sig !== barSig) { barSig = sig; buildActions(id); }
    }
    // above the node; for activities below it, so the work package header stays visible
    place(bar, rect, { below: node(t, id).type === 'activity' });
  }

  chart.subscribe(update);
  document.addEventListener('pointerdown', (e) => {
    if (mode === 'form' && !pop.contains(e.target)) close();
  });
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mode === 'confirm') { e.stopPropagation(); mode = 'actions'; barSig = ''; update(); returnFocus(); }
  });

  return { openForm, openConfirm, get busy() { return mode !== 'actions'; }, get editing() { return mode === 'form'; } };
}
