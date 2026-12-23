// Starts a hidden Chrome or Edge with an empty profile and talks to it directly, so the tests need nothing installed.
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function open() {
  const exe = [process.env.CHROME, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => f && existsSync(f));
  if (!exe) throw new Error('No Chrome or Edge found. Set CHROME to its path.');
  const sleep = ms => new Promise(r => setTimeout(r, ms)), home = mkdtempSync(path.join(os.tmpdir(), 'cutjoy-'));
  const child = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0', '--user-data-dir=' + home, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise((ok, no) => { let s = ''; child.stderr.on('data', d => { s += d; const m = /127\.0\.0\.1:(\d+)/.exec(s); if (m) ok(m[1]); }); setTimeout(() => no(new Error('The browser did not start: ' + s)), 20000); });

  async function tab(url, w, h, dpr = 1) {
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(t.webSocketDebuggerUrl), wait = {}, asked = [], errors = []; let id = 0;
    await new Promise(r => ws.onopen = r);
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) wait[m.id](m.result || {}); if (m.method === 'Network.requestWillBeSent') asked.push(m.params.request.url); if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description); if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text); };
    const cmd = (method, params = {}) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
    const run = async x => { const r = await cmd('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
    for (const d of ['Network', 'Runtime', 'Log', 'Page']) await cmd(d + '.enable');
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
    await cmd('Page.navigate', { url });
    for (let i = 0; i < 100; i++) { await sleep(60); if (await run('document.readyState==="complete"&&location.href!=="about:blank"')) break; }
    await run('document.fonts.ready.then(()=>1)');
    return { cmd, run, asked, errors, shot: async () => (await cmd('Page.captureScreenshot', { format: 'png' })).data, close: () => cmd('Page.close') };
  }
  const tabs = [], keep = async (...a) => { const t = await tab(...a); tabs.push(t); return t; };
  return { tab: keep, tabs, async close() { child.kill(); await sleep(400); try { rmSync(home, { recursive: true, force: true, maxRetries: 5 }); } catch {} } };
}
