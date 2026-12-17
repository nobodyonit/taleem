// Builds the browser app: src/ -> assets/app.js + assets/app.css, and writes index.html.
// Run with: npm run build:app   (the built files are committed, so Vercel needs no build step)
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'assets');
fs.mkdirSync(out, { recursive: true });

await build({
  entryPoints: [path.join(root, 'src/main.jsx')],
  bundle: true,
  format: 'esm',
  target: ['es2020'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  outfile: path.join(out, 'app.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.js': 'jsx' },
  logLevel: 'warning',
});

execFileSync(process.execPath, [path.join(root, 'node_modules/tailwindcss/lib/cli.js'), '-c', path.join(root, 'tailwind.config.cjs'), '-i', path.join(root, 'src/styles.css'), '-o', path.join(out, 'app.css'), '--minify'], { stdio: ['ignore', 'ignore', 'inherit'], cwd: root });

const hash = createHash('sha256').update(fs.readFileSync(path.join(out, 'app.js'))).update(fs.readFileSync(path.join(out, 'app.css'))).digest('hex').slice(0, 10);
const html = fs.readFileSync(path.join(root, 'index.template.html'), 'utf8').replaceAll('__HASH__', hash);
fs.writeFileSync(path.join(root, 'index.html'), html);
const kb = (f) => (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + ' KB';
console.log(`built assets/app.js (${kb('app.js')}), assets/app.css (${kb('app.css')}), index.html  [${hash}]`);
