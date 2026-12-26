import { build, context, type BuildOptions } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const watch = process.argv.includes('--watch');
// Every file of the app is built under /wbs-builder/, the path it is served from. Asset URLs in index.html and
// the code are relative, so nothing else depends on the prefix.
const APP = 'dist/wbs-builder';
const options: BuildOptions = {
  entryPoints: { app: 'src/main.ts' },
  bundle: true,
  format: 'esm',
  splitting: true, // the PDF module (jsPDF) loads only when you print
  outdir: APP,
  chunkNames: 'chunks/[name]-[hash]',
  sourcemap: true,
  logLevel: 'info',
};

function copyStatic() {
  mkdirSync(APP, { recursive: true });
  cpSync('index.html', `${APP}/index.html`);
  cpSync('src/styles.css', `${APP}/styles.css`);
  cpSync('public', APP, { recursive: true }); // the TTFs are fetched when a PDF is made
}

if (watch) {
  copyStatic();
  const ctx = await context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: 'dist', port: 8080 });
  console.log(`http://localhost:${port}/wbs-builder/`);
}
else {
  rmSync('dist', { recursive: true, force: true });
  copyStatic();
  await build({ ...options, minify: true });
}
