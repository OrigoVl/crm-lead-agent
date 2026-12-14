#!/usr/bin/env node
/**
 * Regenerates docs/screenshots/ui-*.png: REAL screenshots of the browser UI.
 * Starts the API on a spare port with a temp database and NO API keys (offline mock mode, fully reproducible),
 * drives the page in headless Google Chrome over the DevTools protocol, and captures the relevant page regions.
 * Usage: npm run screenshots:ui   (override Chrome with CHROME_BIN)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs/screenshots');
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 3101;
const DEBUG_PORT = 9333;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-ui-shots-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, what, timeout = 30000) {
  const t0 = Date.now();
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* not ready yet */
    }
    if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for ${what}`);
    await sleep(150);
  }
}

// ---- 1. API server: temp DB, no keys, so only the offline mock is available ----
const server = spawn('npx', ['tsx', 'src/api/main.ts'], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(PORT),
    CRM_DB_PATH: path.join(tmp, 'crm.db'),
    TRACE_DIR: path.join(tmp, 'traces'),
    OPENAI_API_KEY: '',
    ANTHROPIC_API_KEY: '',
    LOG_LEVEL: 'silent',
  },
  stdio: 'ignore',
});

// ---- 2. headless Chrome with remote debugging ----
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${path.join(tmp, 'chrome')}`,
    '--hide-scrollbars',
    '--no-first-run',
    '--disable-gpu',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

function cleanup() {
  server.kill();
  chrome.kill();
  try {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Chrome may still be flushing its profile; the OS cleans the temp dir */
  }
}
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(1));

try {
  await waitFor(() => fetch(`http://127.0.0.1:${PORT}/api/config`).then((r) => r.ok), 'API server');
  const target = await waitFor(async () => {
    const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
    return list.find((t) => t.type === 'page');
  }, 'Chrome');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const i = ++id;
      pending.set(i, { res, rej });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'eval failed');
    return r.result.value;
  };

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1.5, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await waitFor(() => evalJs(`document.querySelectorAll('#sample option').length === 12`), 'UI to load');
  await sleep(300);

  /** Captures the page region from the top of `fromSel` to the bottom of `toSel`. */
  async function shot(file, fromSel, toSel = fromSel) {
    const r = await evalJs(`(() => {
      const a = document.querySelector(${JSON.stringify(fromSel)}).getBoundingClientRect();
      const b = document.querySelector(${JSON.stringify(toSel)}).getBoundingClientRect();
      return { x: Math.max(0, a.left - 12), y: a.top + window.scrollY - 12, w: a.width + 24, h: b.bottom - a.top + 24 };
    })()`);
    const { data } = await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: r.x, y: Math.max(0, r.y), width: r.w, height: r.h, scale: 1 },
    });
    const png = path.join(OUT, `${file}.png`);
    fs.writeFileSync(png, Buffer.from(data, 'base64'));
    console.log(`  ✓ docs/screenshots/${file}.png`);
  }

  async function reset() {
    await evalJs(`document.getElementById('resetBtn').click()`);
    await waitFor(() => evalJs(`document.getElementById('c2').hidden`), 'reset');
    await sleep(300);
  }
  async function analyse(sampleId) {
    await evalJs(
      `(() => { const s = document.getElementById('sample'); s.value = ${JSON.stringify(sampleId)}; s.dispatchEvent(new Event('change')); })()`,
    );
    await evalJs(`document.getElementById('runBtn').click()`);
    await waitFor(
      () =>
        evalJs(
          `!document.getElementById('c2').hidden && !document.getElementById('runBtn').disabled && document.querySelectorAll('#tTrace tbody tr').length > 1`,
        ),
      `result of ${sampleId}`,
    );
    await sleep(400);
  }
  async function decide(btn) {
    await evalJs(`document.getElementById(${JSON.stringify(btn)}).click()`);
    await waitFor(() => evalJs(`document.getElementById('c3').hidden`), 'decision');
    await sleep(500);
  }

  console.log('UI screenshots:');
  await shot('ui-01-start', '#steps', '#c1');

  await analyse('BC-01');
  await shot('ui-02-review-and-approve-BC-01', '#c2', '#c3');
  await decide('approveBtn');
  await shot('ui-03-saved-to-crm-BC-01', '#c2', '#crm');
  await evalJs(`document.querySelector('#dev details').open = true`);
  await sleep(200);
  await shot('ui-04-developer-trace-BC-01', '#dev');
  await reset();

  await analyse('BC-07');
  await shot('ui-05-injection-warning-BC-07', '#c2');
  await reset();

  await analyse('BC-03');
  await shot('ui-06-possible-duplicate-BC-03', '#c2');
  await reset();

  await analyse('BC-11');
  await shot('ui-07-hot-lead-BC-11', '#c2');
  await reset();

  await analyse('BC-08');
  await shot('ui-08-ukrainian-reply-BC-08', '#c2', '#c3');
  await reset();

  await analyse('BC-09');
  await shot('ui-09-refusal-BC-09', '#c2');
  await analyse('BC-10');
  await shot('ui-10-invalid-input-BC-10', '#c2');
  await analyse('BC-06');
  await shot('ui-11-spam-ignored-BC-06', '#c2');
  await analyse('BC-02');
  await decide('rejectBtn');
  await shot('ui-12-human-rejects-BC-02', '#c2', '#crm');
  ws.close();
} finally {
  cleanup();
}
process.exit(0);
