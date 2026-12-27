// Headless Chrome over the DevTools protocol, plus a static server for the app. No packages.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { spawn } from 'node:child_process';
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
export function serve(root, extra = {}) {
  return new Promise(res => { const s = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    // production routing: jayjaybee.com/projects/apps/gaffer-iq/* -> the app, and the app's own /v2/* -> /*
    const app = '/projects/apps/gaffer-iq/';
    const f = extra[p] || (p.startsWith(app) ? path.join(root, p.slice(app.length).replace(/^v2\//, '')) : path.join(root, '../../../public', p));
    fs.stat(f, (e, st) => { if (e || !st.isFile()) { r.writeHead(404); return r.end(); }
      const h = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
      const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
      if (m) { const a = +m[1], b = m[2] ? +m[2] : st.size - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(r); }
      else { r.writeHead(200, { ...h, 'content-length': st.size }); fs.createReadStream(f).pipe(r); } }); });
    s.listen(0, '127.0.0.1', () => res({ url: `http://127.0.0.1:${s.address().port}/projects/apps/gaffer-iq`, close: () => s.close() })); });
}
export async function launch(args = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giq-cdp-'));
  const proc = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', ...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise((ok, no) => { let b = ''; proc.stderr.on('data', d => { b += d; const m = /ws:\/\/\S+/.exec(b); if (m) ok(m[0]); }); proc.on('exit', () => no(new Error(b))); });
  const sock = new WebSocket(ws); await new Promise(r => sock.onopen = r);
  let id = 0; const wait = new Map(), subs = [];
  sock.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(w[2] + ': ' + m.error.message)) : w[0](m.result); } else subs.forEach(f => f(m)); };
  const raw = (method, params = {}, sessionId) => new Promise((a, b) => { wait.set(++id, [a, b, method]); sock.send(JSON.stringify({ id, method, params, sessionId })); });
  return { raw, async page() {
      const { targetId } = await raw('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true });
      const send = (m, p) => raw(m, p, sessionId); const on = f => subs.push(m => m.sessionId === sessionId && f(m));
      await send('Page.enable'); await send('Runtime.enable');
      const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
      const size = (width, height, dpr = 1, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
      const goto = async u => { const p = new Promise(r => { const f = m => m.method === 'Page.loadEventFired' && r(); on(f); }); await send('Page.navigate', { url: u }); await p; };
      const shot = async f => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };
      return { send, on, ev, size, goto, shot }; },
    async close() { try { await raw('Browser.close'); } catch {} setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }, 800); } };
}
