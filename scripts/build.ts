import { build, context, type BuildOptions } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { statSync } from 'node:fs';
import { zipDirectory } from './zip.js';

const watch = process.argv.includes('--watch');
const options: BuildOptions = {
  entryPoints: { app: 'src/main.ts' },
  bundle: true,
  format: 'esm',
  splitting: true, // the PDF module (jsPDF) loads only when you print
  outdir: 'dist',
  chunkNames: 'chunks/[name]-[hash]',
  sourcemap: true,
  logLevel: 'info',
};

function copyStatic() {
  mkdirSync('dist', { recursive: true });
  cpSync('index.html', 'dist/index.html');
  cpSync('src/styles.css', 'dist/styles.css');
  cpSync('public', 'dist', { recursive: true }); // the TTFs are fetched when a PDF is made
}

if (watch) {
  copyStatic();
  const ctx = await context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: 'dist', port: 8080 });
  console.log(`http://localhost:${port}`);
} else {
  rmSync('dist', { recursive: true, force: true });
  copyStatic();
  await build({ ...options, minify: true });
  // the same site as one archive, ready for Cloudflare Pages direct upload; source maps stay out of it
  const files = zipDirectory('dist', 'wbs-builder.zip', { exclude: (name: string) => name.endsWith('.map') });
  console.log(`wbs-builder.zip: ${files} files, ${(statSync('wbs-builder.zip').size / 1e6).toFixed(1)} MB`);
}
