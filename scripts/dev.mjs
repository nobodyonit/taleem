// Runs Taleem Nest on your own computer: serves the site and the /api routes, like Vercel does.
//   node scripts/dev.mjs            (or double-click start-local.bat on Windows)
// Settings (your Supabase keys) are read from a file NEXT TO the project folder, so they are never
// uploaded to GitHub by accident:   <parent folder>/taleem-nest.env   (e.g. D:\taleem-nest.env)
// A .env file inside the project folder also works.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 3000);
const NEED = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'KEY_ENCRYPTION_SECRET'];
const OUTSIDE = path.join(path.dirname(ROOT), 'taleem-nest.env');
const INSIDE = path.join(ROOT, '.env');

function loadEnv(file) {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const TEMPLATE = `# Taleem Nest — settings for running on your own computer.
# Use the SAME four values you put in Vercel → Settings → Environment Variables.
# This file sits outside the project folder so it is never uploaded to GitHub. Keep it private.

# Supabase → Project Settings → API Keys
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Must be exactly the same as on Vercel, or saved AI keys cannot be read.
KEY_ENCRYPTION_SECRET=
`;

let envFile = process.env.TALEEM_ENV || (fs.existsSync(OUTSIDE) ? OUTSIDE : fs.existsSync(INSIDE) ? INSIDE : null);
if (envFile) Object.assign(process.env, Object.fromEntries(Object.entries(loadEnv(envFile)).filter(([, v]) => v !== '')));
else {
  try { fs.writeFileSync(OUTSIDE, TEMPLATE); envFile = OUTSIDE; console.log(`\nCreated a settings file for you: ${OUTSIDE}`); } catch { /* read-only folder: run offline */ }
}
const missing = NEED.filter((k) => !process.env[k]);

const ROUTES = {};
for (const [route, file] of [['/api/config', 'api/config.js'], ['/api/keys', 'api/keys.js'], ['/api/models', 'api/models.js'], ['/api/ai/chat', 'api/ai/chat.js']]) {
  ROUTES[route] = (await import(pathToFileURL(path.join(ROOT, file)).href)).default;
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  const handler = ROUTES[url.pathname];
  if (handler) {
    req.query = Object.fromEntries(url.searchParams);
    try { await handler(req, res); } catch (e) { console.error('[api]', e); if (!res.headersSent) { res.statusCode = 500; res.end('{"error":"crash"}'); } }
    return;
  }
  if (url.pathname.startsWith('/api/')) { res.statusCode = 404; return res.end('{"error":"NOT_FOUND"}'); }
  // Static files. Only the built site is served, never source, settings or hidden files.
  let rel = decodeURIComponent(url.pathname); if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  const allowed = file === path.join(ROOT, 'index.html') || file.startsWith(path.join(ROOT, 'assets') + path.sep);
  if (!allowed || path.basename(file).startsWith('.')) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`\nPort ${PORT} is already in use. Close the other window running Taleem Nest, or run:  set PORT=3001 && node scripts\\dev.mjs`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('\n  Taleem Nest is running on your computer');
  console.log(`  Open:  http://localhost:${PORT}\n`);
  if (missing.length) {
    console.log(`  Offline mode: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} empty${envFile ? ' in ' + envFile : ''}.`);
    console.log('  Only the student demo works. Fill in the settings file and start again to use');
    console.log('  school, teacher and student accounts.\n');
  } else {
    console.log(`  Using Supabase: ${process.env.SUPABASE_URL}`);
    console.log(`  Settings file:  ${envFile}\n`);
  }
  console.log('  Keep this window open while you use the app. Press Ctrl+C to stop.\n');
  if (process.platform === 'win32' && process.env.TN_OPEN !== '0') { try { spawn('cmd', ['/c', 'start', '', `http://localhost:${PORT}`], { detached: true, stdio: 'ignore' }).unref(); } catch { /* open it yourself */ } }
});
