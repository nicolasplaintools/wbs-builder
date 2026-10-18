import { build, context } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const watch = process.argv.includes('--watch');
const options = {
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  outfile: 'dist/app.js',
  loader: { '.ttf': 'dataurl' },
  sourcemap: true,
  logLevel: 'info',
};

function copyStatic() {
  mkdirSync('dist', { recursive: true });
  cpSync('index.html', 'dist/index.html');
  cpSync('src/styles.css', 'dist/styles.css');
  cpSync('public', 'dist', { recursive: true, filter: (src) => !src.endsWith('.ttf') });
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
}
