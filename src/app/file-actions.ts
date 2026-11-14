// Opening, creating, saving and dropping project files; replacing the project asks first when it has unsaved changes.
import { FileError, parseFileChecked, toJson } from '../io/file.js';
import { parseOutline } from '../io/outline.js';
import { createTree, node, type Tree } from '../model/tree.js';
import type { createBar } from '../view/bar.js';
import { byId } from '../view/dom.js';

const $ = byId;
const MAX_SHOWN_ERRORS = 8; // outline errors listed in the bar before "…and n more"

export interface FileDeps {
  bar: ReturnType<typeof createBar>;
  getTree: () => Tree;
  setTree: (tree: Tree) => void;
  isDirty: () => boolean;
  setDirty: (dirty: boolean) => void;
}

export class FileActions {
  // File System Access handle for write-back, where supported
  private fileHandle: FileSystemFileHandleLike | null = null;

  constructor(private readonly deps: FileDeps) {
    this.bindNew();
    this.bindOpen();
    this.bindDrop();
    $('save').addEventListener('click', () => void this.save());
  }

  loadText(text: string, name = ''): boolean {
    const { bar, setTree } = this.deps;
    if (text.includes('\u0000')) {
      bar.message('This is not a WBS file or a text outline.', true);
      return false;
    }
    const isJson = /\.json$/i.test(name) || text.trimStart().startsWith('{');
    try {
      let warnings: string[] = [];
      if (isJson) {
        const read = parseFileChecked(text);
        setTree(read.tree);
        warnings = read.warnings;
      }
      else if (!this.loadOutline(text)) {
        return false;
      }
      bar.clear();
      if (warnings.length) {
        bar.message(warnings.join('\n'));
      }
      return true;
    }
    catch (e) {
      if (!(e instanceof FileError)) {
        throw e;
      }
      bar.message(e.message, true);
      return false;
    }
  }

  private loadOutline(text: string): boolean {
    const { tree: parsed, errors } = parseOutline(text);
    if (!parsed) {
      const shown = errors.slice(0, MAX_SHOWN_ERRORS).map((e) => `Line ${e.line}: ${e.message}`);
      if (errors.length > MAX_SHOWN_ERRORS) {
        shown.push(`…and ${errors.length - MAX_SHOWN_ERRORS} more`);
      }
      this.deps.bar.message(shown.join('\n'), true);
      return false;
    }
    this.deps.setTree(parsed);
    return true;
  }

  // replacing the project with unsaved file changes asks first, inline
  private guard(action: () => unknown): void {
    if (!this.deps.isDirty()) {
      void action();
      return;
    }
    this.deps.bar.ask({ text: 'This replaces the project, which has unsaved file changes.',
      actions: [{ label: 'Replace', run: () => void action() }, { label: 'Cancel' }] });
  }

  private bindNew(): void {
    const { bar, setTree, setDirty } = this.deps;
    $('new').addEventListener('click', () => this.guard(() => {
      bar.ask({
        text: 'New WBS:',
        fields: [{ name: 'name', label: 'Project name', value: '' }],
        actions: [
          { label: 'Create',
            run: ({ name }) => {
              this.fileHandle = null;
              setTree(createTree(name.trim() || 'Project'));
              setDirty(true);
            } },
          { label: 'Cancel' },
        ],
      });
    }));
  }

  private bindOpen(): void {
    $('open').addEventListener('click', () => this.guard(() => this.open()));
    $('file').addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const f = input.files?.[0];
      input.value = '';
      if (f) {
        void f.text().then((text) => {
          if (this.loadText(text, f.name)) {
            this.fileHandle = null;
          }
        });
      }
    });
  }

  private async open(): Promise<void> {
    if (window.showOpenFilePicker) {
      try {
        const [handle] = await window.showOpenFilePicker({ types: [{ description: 'WBS or outline',
          accept: { 'application/json': ['.json'], 'text/plain': ['.txt', '.md'] } }] });
        const file = await handle.getFile();
        if (this.loadText(await file.text(), file.name)) {
          this.fileHandle = /\.json$/i.test(file.name) ? handle : null;
        }
        return;
      }
      catch (e) {
        if ((e as Error).name === 'AbortError') {
          return;
        }
      }
    }
    $('file').click();
  }

  async save(): Promise<void> {
    const tree = this.deps.getTree();
    const text = toJson(tree);
    const fileName = `${node(tree, tree.rootId).name.replace(/[^\w.-]+/g, '-')}.wbs.json`;
    const result = window.showSaveFilePicker ? await this.saveToHandle(text, fileName) : 'download';
    if (result === 'cancelled') {
      return;
    }
    if (result === 'download') {
      this.download(text, fileName);
    }
    this.deps.setDirty(false);
  }

  private async saveToHandle(text: string, fileName: string): Promise<'saved' | 'cancelled' | 'download'> {
    try {
      this.fileHandle ??= await window.showSaveFilePicker!({ suggestedName: fileName,
        types: [{ description: 'WBS file', accept: { 'application/json': ['.json'] } }] });
      const w = await this.fileHandle.createWritable();
      await w.write(text);
      await w.close();
      return 'saved';
    }
    catch (e) {
      if ((e as Error).name === 'AbortError') {
        return 'cancelled';
      }
      this.fileHandle = null; // fall back to a download
      return 'download';
    }
  }

  private download(text: string, fileName: string): void {
    const a = Object.assign(document.createElement('a'),
      { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: fileName });
    a.click();
    URL.revokeObjectURL(a.href);
  }

  private bindDrop(): void {
    const canvas = $('canvas');
    canvas.addEventListener('dragover', (e) => {
      e.preventDefault();
      canvas.classList.add('dragover');
    });
    canvas.addEventListener('dragleave', () => canvas.classList.remove('dragover'));
    canvas.addEventListener('drop', (e) => {
      e.preventDefault();
      canvas.classList.remove('dragover');
      const f = e.dataTransfer?.files[0];
      if (!f) {
        return;
      }
      if (!/\.(json|txt|md|wbs)$/i.test(f.name) && !/^text\//.test(f.type)) {
        this.deps.bar.message(`“${f.name}” is not a WBS file or a text outline.`, true);
        return;
      }
      this.guard(async () => {
        if (this.loadText(await f.text(), f.name)) {
          this.fileHandle = null;
        }
      });
    });
  }
}
