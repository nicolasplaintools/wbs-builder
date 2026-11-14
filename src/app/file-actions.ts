// Opening, creating, saving and dropping project files; replacing the project asks first when it has unsaved changes.
import { FileError, parseFileChecked, toJson } from '../io/file.js';
import { parseOutline } from '../io/outline.js';
import { createTree, node, type Tree } from '../model/tree.js';
import type { createBar } from '../view/bar.js';
import { byId } from '../view/dom.js';

const $ = byId;

export interface FileDeps {
  bar: ReturnType<typeof createBar>;
  getTree: () => Tree;
  setTree: (tree: Tree) => void;
  isDirty: () => boolean;
  setDirty: (dirty: boolean) => void;
}

export function createFileActions({ bar, getTree, setTree, isDirty, setDirty }: FileDeps) {
  let fileHandle: FileSystemFileHandleLike | null = null; // File System Access handle for write-back, where supported

  function loadText(text: string, name = ''): boolean {
    if (text.includes('\u0000')) {
      bar.message('This is not a WBS file or a text outline.', true); return false;
    }
    const isJson = /\.json$/i.test(name) || text.trimStart().startsWith('{');
    let warnings: string[] = [];
    try {
      if (isJson) {
        const read = parseFileChecked(text);
        setTree(read.tree);
        warnings = read.warnings;
      }
      else {
        const { tree: parsed, errors } = parseOutline(text);
        if (!parsed) {
          const shown = errors.slice(0, 8).map((e) => `Line ${e.line}: ${e.message}`);
          if (errors.length > 8) {
            shown.push(`…and ${errors.length - 8} more`);
          }
          bar.message(shown.join('\n'), true);
          return false;
        }
        setTree(parsed);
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

  // replacing the project with unsaved file changes asks first, inline
  function guard(action: () => unknown): void {
    if (!isDirty()) {
      void action(); return;
    }
    bar.ask({ text: 'This replaces the project, which has unsaved file changes.',
      actions: [{ label: 'Replace', run: () => void action() }, { label: 'Cancel' }] });
  }

  $('new').addEventListener('click', () => guard(() => {
    bar.ask({
      text: 'New WBS:',
      fields: [{ name: 'name', label: 'Project name', value: '' }],
      actions: [
        { label: 'Create',
          run: ({ name }) => {
            fileHandle = null; setTree(createTree(name.trim() || 'Project')); setDirty(true);
          } },
        { label: 'Cancel' },
      ],
    });
  }));

  $('open').addEventListener('click', () => guard(async () => {
    if (window.showOpenFilePicker) {
      try {
        const [handle] = await window.showOpenFilePicker({ types: [{ description: 'WBS or outline',
          accept: { 'application/json': ['.json'], 'text/plain': ['.txt', '.md'] } }] });
        const file = await handle.getFile();
        if (loadText(await file.text(), file.name)) {
          fileHandle = /\.json$/i.test(file.name) ? handle : null;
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
  }));
  $('file').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) {
      void f.text().then((text) => {
        if (loadText(text, f.name)) {
          fileHandle = null;
        }
      });
    }
  });

  async function save(): Promise<void> {
    const tree = getTree();
    const text = toJson(tree);
    const fileName = `${node(tree, tree.rootId).name.replace(/[^\w.-]+/g, '-')}.wbs.json`;
    if (window.showSaveFilePicker) {
      try {
        fileHandle ??= await window.showSaveFilePicker({ suggestedName: fileName,
          types: [{ description: 'WBS file', accept: { 'application/json': ['.json'] } }] });
        const w = await fileHandle.createWritable();
        await w.write(text);
        await w.close();
        setDirty(false);
        return;
      }
      catch (e) {
        if ((e as Error).name === 'AbortError') {
          return;
        }
        fileHandle = null; // fall back to a download
      }
    }
    const a = Object.assign(document.createElement('a'),
      { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: fileName });
    a.click();
    URL.revokeObjectURL(a.href);
    setDirty(false);
  }

  const canvas = $('canvas');
  canvas.addEventListener('dragover', (e) => {
    e.preventDefault(); canvas.classList.add('dragover');
  });
  canvas.addEventListener('dragleave', () => canvas.classList.remove('dragover'));
  canvas.addEventListener('drop', (e) => {
    e.preventDefault();
    canvas.classList.remove('dragover');
    const f = e.dataTransfer?.files[0];
    if (!f) {
      return;
    }
    if (!/\.(json|txt|md|wbs)$/i.test(f.name)
      && !/^text\//.test(f.type)) {
      return bar.message(`“${f.name}” is not a WBS file or a text outline.`, true);
    }
    guard(async () => {
      if (loadText(await f.text(), f.name)) {
        fileHandle = null;
      }
    });
  });

  $('save').addEventListener('click', () => void save());
  return { loadText, save };
}
