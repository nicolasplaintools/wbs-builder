// The name and effort fields of the node panel (and the progress fields in the Progress view), with Apply and Cancel.
// Apply is one undo step. Cancel puts the stored values back, or, for a node that was just added, removes it again.
import type { NodeFields } from '../model/edit-commands/actions.js';
import { canSetRough, node, type Tree, type WbsNode } from '../model/tree.js';
import { ACT } from '../model/vocab.js';
import { button } from '../ui/button.js';
import { h, isEscape } from '../ui/dom.js';
import { formParts, readForm, type FormParts } from './edit-form.js';
import { msg } from '../i18n/index.js';

export interface NodeFormDeps {
  getTree: () => Tree;
  apply: (id: string, fields: NodeFields) => void;
  clearProgress: (id: string) => void;
  discardNew: (id: string) => void;
  finished: () => void; // the edit is over: the focus goes back to the chart
}

// what the form shows; a change of anything else (the responsible, the risks) must not rebuild it under the user's hand
const signature = (t: Tree, id: string, n: WbsNode): string => JSON.stringify([id, n.name,
  n.type === ACT ? [n.effort, n.actual, n.remaining] : n.roughEffort, t.view, canSetRough(t, id),
  t.settings.displayUnit, t.settings.hoursPerDay]);

export class NodeForm {
  readonly el = h('form', { class: 'node-form', 'aria-label': msg.node.form });
  private id: string | null = null;
  private sig = '';
  private fresh = false; // the node was just added: Cancel removes it
  private parts: FormParts | null = null;
  private dirty = false;

  constructor(private readonly deps: NodeFormDeps) {
    this.el.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
    this.el.addEventListener('input', () => {
      this.dirty = true;
    });
    this.el.addEventListener('keydown', (e) => {
      if (isEscape(e)) {
        e.stopPropagation();
        this.cancel();
      }
    });
  }

  // something typed has not been applied
  get editing(): boolean {
    return this.dirty;
  }

  // the node shown was just added and has not been applied yet
  get adding(): boolean {
    return this.fresh;
  }

  // shows the node; the fields are rebuilt only when what they show has changed, so typing is not lost
  show(id: string, { force = false, fresh = false } = {}): void {
    const t = this.deps.getTree();
    const n = node(t, id);
    const sig = signature(t, id, n);
    if (!force && !fresh && id === this.id && sig === this.sig) {
      return;
    }
    this.fresh = fresh;
    this.id = id;
    this.sig = sig;
    this.dirty = false;
    this.build(t, id, n);
  }

  private build(t: Tree, id: string, n: WbsNode): void {
    const parts = formParts(t, id, n);
    const problem = h('p', { class: 'form-error', role: 'alert', hidden: '' });
    const clear = n.type === ACT && parts.progress && (n.actual || n.remaining)
      ? [button(msg.node.clearProgress, () => this.deps.clearProgress(id), { title: msg.node.clearProgressTitle })]
      : [];
    this.parts = parts;
    // the plan rows and the progress rows are two sections; the problem and the buttons close the form
    const progress = parts.progress?.rows ?? [];
    const plan = parts.rows.filter((r) => !progress.includes(r));
    this.el.replaceChildren(
      h('div', { class: 'node-section' }, h('h2', { class: 'node-heading' }, msg.node.details),
        h('label', { class: 'row' }, h('span', {}, msg.common.name), parts.name), ...plan),
      ...(progress.length
        ? [h('div', { class: 'node-section' }, h('h2', { class: 'node-heading' }, msg.common.progress), ...progress)]
        : []),
      problem, h('div', { class: 'actions' }, ...clear, h('button', { type: 'submit' }, msg.common.apply),
        button(msg.common.cancel, () => this.cancel())));
  }

  // puts the cursor in the first field, its text selected so that typing replaces it
  focusFirst(): void {
    const first = this.parts?.progress?.actual ?? this.parts?.name;
    first?.focus();
    first?.select();
  }

  private submit(): void {
    const { parts, id } = this;
    const problem = this.el.querySelector<HTMLElement>('.form-error');
    if (!parts || id === null || !problem) {
      return;
    }
    const read = readForm(parts);
    if ('error' in read) { // the form stays as it is, nothing changes
      problem.textContent = read.error;
      problem.hidden = false;
      read.field.setAttribute('aria-invalid', 'true');
      read.field.focus();
      return;
    }
    this.fresh = false;
    this.dirty = false;
    this.deps.apply(id, read.fields);
    this.show(id, { force: true });
    this.deps.finished();
  }

  cancel(): void {
    const { id, fresh } = this;
    if (id === null) {
      return;
    }
    this.fresh = false;
    this.dirty = false;
    if (fresh) {
      this.deps.discardNew(id);
    }
    else {
      this.show(id, { force: true });
    }
    this.deps.finished();
  }
}
