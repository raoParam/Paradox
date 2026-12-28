/**
 * Reproducible release-candidate smoke test for the built PARADOX web app.
 * Verifies dist/index.html, asset integrity, and live HTTP serving on vite preview.
 * Usage: node scripts/smoke-test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const PORT = 4179;
const URL = `http://127.0.0.1:${PORT}/`;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

assert(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'dist/index.html missing — run npm run build first');
const html = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
assert(html.includes('PARADOX'), 'dist/index.html missing PARADOX title/content');
assert(/assets\/index-[^"]+\.js/.test(html), 'dist/index.html missing bundled JS entry');
assert(/assets\/index-[^"]+\.css/.test(html), 'dist/index.html missing bundled CSS entry');

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  stdio: 'ignore',
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = false;
try {
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch(URL);
      if (res.ok) {
        const body = await res.text();
        assert(body.includes('PARADOX'), 'Preview response missing PARADOX');
        ok = true;
        break;
      }
    } catch {
      // retry
    }
    await wait(250);
  }
  assert(ok, `Preview server failed to respond at ${URL}`);
  console.log(`PASS: smoke-test verified dist assets & HTTP 200 at ${URL}`);
} finally {
  preview.kill('SIGTERM');
}
