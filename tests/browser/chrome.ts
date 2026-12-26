// Drives the Chrome or Edge already on this computer through its own debugging protocol, so the browser tests need no extra package.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLACES = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export interface Page { run<T = any>(code: string): Promise<T>; go(url: string, size?: [number, number]): Promise<void>; until(code: string, ms?: number): Promise<void>; shot(): Promise<Buffer>; key(name: 'Tab' | 'Enter' | 'Escape'): Promise<void>; net(how: 'offline' | 'slow' | 'normal'): Promise<void>; cpu(times: number): Promise<void>; errors: string[] }
/** Things a headless browser cannot show are recorded instead: printed pages, spoken lines, saved files and opened windows. */
const RECORD = `window.__did = { print: [], say: [], file: [], open: [] };
window.print = () => __did.print.push(document.getElementById('paper')?.innerText ?? ''); window.open = (u) => { __did.open.push(String(u)); return null; };
SpeechSynthesis.prototype.speak = function (u) { __did.say.push([u.lang, u.text]); setTimeout(() => u.onend?.(), 5); };
{ const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.arrayBuffer?.().then((a) => __did.file.push({ type: b.type, size: a.byteLength, text: /text|json|xml|calendar/.test(b.type) ? new TextDecoder().decode(a) : '' })); return make.call(URL, b); }; }`;

export async function chrome() {
  const exe = PLACES.find((p) => p && existsSync(p)); if (!exe) throw new Error('No Chrome or Edge found. Set CHROME to its path.');
  const dir = mkdtempSync(join(tmpdir(), 'ndr-chrome-')), child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars', '--window-size=1280,800', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise<string>((ok, no) => { let text = ''; const t = setTimeout(() => no(new Error('Chrome did not start')), 30000); child.stderr.on('data', (d) => { text += d; const m = /DevTools listening on (ws:\S+)/.exec(text); if (m) { clearTimeout(t); ok(m[1]); } }); });
  const ws = new WebSocket(address); await new Promise((ok) => { ws.onopen = ok; }); let n = 0; const waiting = new Map<number, { ok(v: any): void; no(e: Error): void }>(), heard: ((m: any) => void)[] = [];
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)), w = waiting.get(m.id); if (w) { waiting.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); } else for (const f of heard) f(m); };
  const send = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((ok, no) => { const id = ++n; waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  async function page(origin: string): Promise<Page> {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), errors: string[] = [], on = (m: string, p?: object) => send(m, p, sessionId);
    heard.push((m) => { if (m.sessionId !== sessionId) return; if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && /Content Security/.test(m.params.entry.text)) errors.push(m.params.entry.text); });
    await Promise.all([on('Page.enable'), on('Runtime.enable'), on('Log.enable'), on('Page.addScriptToEvaluateOnNewDocument', { source: RECORD }), send('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite', 'notifications', 'geolocation', 'wakeLockScreen'] }), send('Browser.setDownloadBehavior', { behavior: 'deny' }), on('Emulation.setFocusEmulationEnabled', { enabled: true })]);
    const p: Page = {
      errors,
      async run(code) { const r = await on('Runtime.evaluate', { expression: `(async () => { ${/\breturn\b/.test(code) ? code : `return (${code});`} })()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; },
      async go(url, size = [1280, 800]) { await on('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: size[0] < 800 }); await on('Emulation.setGeolocationOverride', { latitude: 26.1542, longitude: 85.8918, accuracy: 12 }); await on('Page.navigate', { url: 'about:blank' }); await on('Page.navigate', { url: /^http/.test(url) ? url : origin + url }); await p.until("document.readyState === 'complete'"); },
      async until(code, ms = 15000) { const end = Date.now() + ms; for (;;) { if (await p.run(code).catch(() => false)) return; if (Date.now() > end) throw new Error('Waited too long for: ' + code); await wait(60); } },
      async key(name) { const code = { Tab: 9, Enter: 13, Escape: 27 }[name], k = { key: name, code: name, windowsVirtualKeyCode: code, ...(name === 'Enter' ? { text: '\r' } : {}) }; await on('Input.dispatchKeyEvent', { type: 'keyDown', ...k }); await on('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); },
      /** Makes the processor this many times slower, as on a cheap phone. */
      async cpu(times) { await on('Emulation.setCPUThrottlingRate', { rate: times }); },
      // "slow" is a weak 3G signal: 400 kbit a second and 800 ms for every question.
      async net(how) { await on('Network.enable'); await on('Network.emulateNetworkConditions', { offline: how === 'offline', latency: how === 'slow' ? 800 : 0, downloadThroughput: how === 'slow' ? 50_000 : -1, uploadThroughput: how === 'slow' ? 50_000 : -1 }); },
      async shot() { return Buffer.from((await on('Page.captureScreenshot', { format: 'png' })).data, 'base64'); },
    };
    return p;
  }
  return { page, async close() { await send('Browser.close').catch(() => {}); ws.close(); await new Promise<void>((ok) => { if (child.exitCode !== null) return ok(); child.once('exit', () => ok()); setTimeout(() => { child.kill(); ok(); }, 5000); }); await wait(300); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows may hold a file a little longer */ } } };
}

/** The real app over HTTP, with a mock TMS behind it. */
export async function app() {
  process.env.EVAL_HOOKS = '1';
  const { createApp } = await import('../../src/server.ts'), { Service } = await import('../../src/service.ts'), { Store } = await import('../../src/store.ts'), { MockTms } = await import('../mock-tms.ts'), { config } = await import('../../src/config.ts');
  const say = console.log; console.log = () => {}; const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, llm: null }); await svc.store.init(); svc.liveTenant = svc.addTenant('live');
  const server = createApp(svc).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r));
  return { say, tms, svc, config, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, async close() { server.closeAllConnections(); server.close(); await svc.stop(); await tms.stop(); } };
}

/** Runs one check for every tool on a page. A tool without a check fails, so none can be added and forgotten. */
export async function every(page: Page, name: string, checks: Record<string, string | [string, string]>, say: (t: string) => void, reset = '') {
  const ids = await page.run<string[]>(`ndrTools[${JSON.stringify(name)}].list.map((x) => x.id)`), bad: string[] = [], only = process.argv[3]?.split(',');
  for (const id of Object.keys(checks)) if (!ids.includes(id)) bad.push(`${id}: checked, but not on the page`);
  for (const id of ids) {
    if (only && !only.includes(id)) continue; const c = checks[id]; if (!c) { bad.push(`${id}: has no check`); continue; } const [before, after] = typeof c === 'string' ? ['', c] : c;
    try {
      await page.run(`document.querySelectorAll('dialog[open]').forEach((d) => d.close()); for (const k in __did) __did[k].length = 0; ${reset}; return 1`); if (before) await page.run(before + '; return 1');
      // Tools that ask a question wait for an answer, so the check starts them and looks at the page meanwhile.
      await page.run(`window.__said = null; ndrTools[${JSON.stringify(name)}].go(${JSON.stringify(id)}).then((t) => { window.__said = t; }); return 1`); await page.until(`const said = window.__said, did = __did; return !!(${after});`, 9000);
    } catch (e) { bad.push(`${id}: ${(e as Error).message.split('\n')[0].slice(0, 220)} | said: ${await page.run('window.__said').catch(() => '?')}`); }
  }
  const n = only ? ids.filter((x) => only.includes(x)).length : ids.length; say(`${name}: ${n - bad.length} of ${n} tools do what they say`); for (const b of bad) say('  ✖ ' + b); return bad.length;
}
