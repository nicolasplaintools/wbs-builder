// Opening, creating, saving and dropping project files; replacing the project asks first when it has unsaved changes.
import { FileError, parseFileChecked, toJson } from '../files/formats/file.js';
import { parseOutline } from '../files/formats/outline.js';
import { createTree, node, type Tree } from '../model/tree.js';
import type { Bar } from '../ui/bar.js';
import { byId } from '../ui/dom.js';
import { msg } from '../i18n/index.js';

const $ = byId;
const MAX_SHOWN_ERRORS = 8; // outline errors listed in the bar before "…and n more"

export interface FileDeps {
  bar: Bar;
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
    if (text.includes('\u0000')) {
      this.refuse(msg.file.neither);
      return false;
    }
    const isJson = /\.json$/i.test(name) || text.trimStart().startsWith('{');
    try {
      const warnings = isJson ? this.loadJson(text) : this.loadOutline(text);
      if (!warnings) {
        return false;
      }
      this.showWarnings(warnings);
      return true;
    }
    catch (e) {
      if (!(e instanceof FileError)) {
        throw e;
      }
      this.refuse(e.message);
      return false;
    }
  }

  private refuse(message: string): void {
    this.deps.bar.message(message, true);
  }

  private showWarnings(warnings: string[]): void {
    this.deps.bar.clear();
    if (warnings.length) {
      this.deps.bar.message(warnings.join('\n'));
    }
  }

  // -> the warnings of the file; throws FileError when it cannot be read
  private loadJson(text: string): string[] {
    const { tree, warnings } = parseFileChecked(text);
    this.deps.setTree(tree);
    return warnings;
  }

  // -> no warnings, or null when the outline has errors (they are shown)
  private loadOutline(text: string): string[] | null {
    const { tree, errors } = parseOutline(text);
    if (!tree) {
      this.showOutlineErrors(errors);
      return null;
    }
    this.deps.setTree(tree);
    return [];
  }

  private showOutlineErrors(errors: { line: number; message: string }[]): void {
    const shown = errors.slice(0, MAX_SHOWN_ERRORS).map((e) => msg.outline.line(e.line, e.message));
    if (errors.length > MAX_SHOWN_ERRORS) {
      shown.push(msg.outline.more(errors.length - MAX_SHOWN_ERRORS));
    }
    this.refuse(shown.join('\n'));
  }

  // a file picked or dropped; once loaded, Save no longer writes to the file opened before
  private async loadFile(file: File): Promise<void> {
    if (this.loadText(await file.text(), file.name)) {
      this.fileHandle = null;
    }
  }

  // replacing the project with unsaved file changes asks first, inline
  private guard(action: () => unknown): void {
    if (!this.deps.isDirty()) {
      void action();
      return;
    }
    this.deps.bar.ask({ text: msg.app.replaceQuestion,
      actions: [{ label: msg.app.replace, run: () => void action() }, { label: msg.common.cancel }] });
  }

  private bindNew(): void {
    $('new').addEventListener('click', () => this.guard(() => this.askNewProject()));
  }

  private askNewProject(): void {
    this.deps.bar.ask({
      text: msg.app.newWbs,
      fields: [{ name: 'name', label: msg.app.projectName, value: '' }],
      actions: [
        { label: msg.app.create, run: ({ name }) => this.createProject(name) },
        { label: msg.common.cancel },
      ],
    });
  }

  private createProject(name: string): void {
    this.fileHandle = null;
    this.deps.setTree(createTree(name.trim() || msg.defaults.project));
    this.deps.setDirty(true);
  }

  private bindOpen(): void {
    $('open').addEventListener('click', () => this.guard(() => this.open()));
    $('file').addEventListener('change', (e) => this.onFileChosen(e.target as HTMLInputElement));
  }

  private onFileChosen(input: HTMLInputElement): void {
    const f = input.files?.[0];
    input.value = ''; // choosing the same file again must still fire
    if (f) {
      void this.loadFile(f);
    }
  }

  private async open(): Promise<void> {
    if (window.showOpenFilePicker && await this.openWithPicker()) {
      return;
    }
    $('file').click();
  }

  // false: the picker failed, so fall back to the file input
  private async openWithPicker(): Promise<boolean> {
    try {
      const [handle] = await window.showOpenFilePicker!({ types: [{ description: msg.file.pickerOutline,
        accept: { 'application/json': ['.json'], 'text/plain': ['.txt', '.md'] } }] });
      const file = await handle.getFile();
      if (this.loadText(await file.text(), file.name)) {
        this.fileHandle = /\.json$/i.test(file.name) ? handle : null;
      }
      return true;
    }
    catch (e) {
      return (e as Error).name === 'AbortError';
    }
  }

  async save(): Promise<void> {
    const tree = this.deps.getTree();
    const fileName = `${node(tree, tree.rootId).name.replace(/[^\w.-]+/g, '-')}.wbs.json`;
    if (await this.write(toJson(tree), fileName)) {
      this.deps.setDirty(false);
    }
  }

  // to the chosen file where the browser allows it, else as a download; false when cancelled
  private async write(text: string, fileName: string): Promise<boolean> {
    const result = window.showSaveFilePicker ? await this.saveToHandle(text, fileName) : 'download';
    if (result === 'download') {
      this.download(text, fileName);
    }
    return result !== 'cancelled';
  }

  private async saveToHandle(text: string, fileName: string): Promise<'saved' | 'cancelled' | 'download'> {
    try {
      this.fileHandle ??= await window.showSaveFilePicker!({ suggestedName: fileName,
        types: [{ description: msg.file.pickerFile, accept: { 'application/json': ['.json'] } }] });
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
      this.openDropped(e.dataTransfer?.files[0]);
    });
  }

  private openDropped(f: File | undefined): void {
    if (!f) {
      return;
    }
    if (!/\.(json|txt|md|wbs)$/i.test(f.name) && !/^text\//.test(f.type)) {
      this.refuse(msg.file.neitherNamed(f.name));
      return;
    }
    this.guard(() => this.loadFile(f));
  }
}
