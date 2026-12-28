// Writes public/THIRD-PARTY-NOTICES.txt: the licence texts of everything the built site contains from other authors,
// that is the packages bundled into the JavaScript (found through the source maps of dist/) and the IBM Plex fonts.
//   npm run build && npm run notices && npm run build
// (the second build copies the new file into dist/)
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const DIST = 'dist/wbs-builder';
const FONT_PACKAGES = ['@ibm/plex-sans', '@ibm/plex-sans-condensed'];
const LICENCE_FILE = /^(licen[cs]e|copying)/i;

interface Pkg { name: string; version: string; license: string; dir: string }

function mapFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      return mapFiles(p);
    }
    return p.endsWith('.map') ? [p] : [];
  });
}

// a folder is a package when its package.json has a name (some only say {"type": "module"})
const isPackage = (dir: string): boolean => existsSync(join(dir, 'package.json'))
  && typeof (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name?: unknown }).name === 'string';

// the package a source file belongs to: the nearest folder above it, inside node_modules, that is a package
function packageDir(file: string): string | null {
  let dir = dirname(file);
  while (dir.includes('node_modules') && dir !== dirname(dir)) {
    if (!dir.endsWith('node_modules') && isPackage(dir)) {
      return dir;
    }
    dir = dirname(dir);
  }
  return null;
}

function read(dir: string): Pkg {
  const j = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Record<string, unknown>;
  return { name: String(j['name']), version: String(j['version']), license: String(j['license']), dir };
}

function bundled(): Pkg[] {
  const dirs = new Set<string>();
  for (const map of mapFiles(DIST)) {
    const { sources } = JSON.parse(readFileSync(map, 'utf8')) as { sources: string[] };
    for (const s of sources) {
      const dir = s.includes('node_modules') ? packageDir(resolve(dirname(map), s)) : null;
      if (dir) {
        dirs.add(dir);
      }
    }
  }
  return [...dirs].map(read);
}

function texts(p: Pkg): string {
  const files = readdirSync(p.dir).filter((f) => LICENCE_FILE.test(f) && statSync(join(p.dir, f)).isFile()).sort();
  return files.length ? files.map((f) => readFileSync(join(p.dir, f), 'utf8').trim()).join('\n\n')
    : `(${p.name} ships no licence file; its package.json says ${p.license})`;
}

const pkgs = [...bundled(), ...FONT_PACKAGES.map((n) => read(resolve('node_modules', n)))]
  .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const seen = new Set<string>();
const parts = ['Third-party notices', '',
  'WBS builder (MIT, see LICENSE) contains the software and fonts below. Each is used under its own licence, whose',
  'text follows. The list comes from the built files; regenerate it with `npm run notices`. A few bundled files also',
  'carry their own licence comments (for example tslib, 0BSD, inside html2canvas); those stay in the files.', ''];
for (const p of pkgs) {
  const key = `${p.name}@${p.version}`;
  if (!seen.has(key)) {
    seen.add(key);
    parts.push('='.repeat(78), `${p.name} ${p.version} (${p.license})`, '='.repeat(78), '', texts(p), '');
  }
}
// Plex Sans JP is not installed as a package: its licence sits beside the font files
parts.push('='.repeat(78), 'IBM Plex Sans JP, Google Fonts copy (OFL-1.1)', '='.repeat(78), '',
  readFileSync('public/fonts/IBMPlexSansJP-LICENSE.txt', 'utf8').trim(), '');
writeFileSync('public/THIRD-PARTY-NOTICES.txt', `${parts.join('\n')}\n`);
console.log(`${seen.size} packages: ${[...seen].join(', ')}`);
