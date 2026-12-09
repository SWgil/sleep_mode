// Playwright smoke test. Serves the repo with python's http.server and stubs the YouTube API.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 8765;
const BASE = `http://127.0.0.1:${PORT}/`;
const VID = 'https://youtu.be/dQw4w9WgXcQ';

// Fake YT IFrame API: records calls on window.__yt and lets tests fire events.
const YT_STUB = `
window.__yt = { loaded: [], volume: [], stopped: 0, player: null };
window.YT = { PlayerState: { ENDED: 0, PLAYING: 1 }, Player: function (el, opts) {
  const p = this; window.__yt.player = p; p.opts = opts;
  p.loadVideoById = id => window.__yt.loaded.push(id);
  p.setVolume = v => window.__yt.volume.push(v);
  p.stopVideo = () => window.__yt.stopped++;
  p.playVideo = () => {};
  if (opts.videoId) window.__yt.loaded.push(opts.videoId);
  setTimeout(() => opts.events && opts.events.onReady && opts.events.onReady({ target: p }), 0);
} };
window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();
`;

const steps = [];
export function step(name, fn) { steps.push([name, fn]); }

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE); return; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  throw new Error('server did not start');
}

step('empty state disables start', async page => {
  assert.equal(await page.locator('#start').isDisabled(), true);
  assert.equal(await page.locator('#empty-hint').isVisible(), true);
});

step('settings: add, reject, persist, remove', async page => {
  await page.click('#settings-btn');
  await page.fill('#url-input', VID);
  await page.click('#add-btn');
  assert.equal(await page.locator('#video-list li').count(), 1);
  await page.fill('#url-input', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.click('#add-btn');
  assert.equal((await page.textContent('#add-error')).trim(), '이미 등록된 영상이에요');
  await page.fill('#url-input', 'nope');
  await page.click('#add-btn');
  assert.equal((await page.textContent('#add-error')).trim(), '유튜브 링크가 아니에요');
  await page.reload();
  await page.click('#settings-btn');
  assert.equal(await page.locator('#video-list li').count(), 1);
  await page.click('#settings-close');
  assert.equal(await page.locator('#start').isDisabled(), false);
  assert.equal(await page.locator('#empty-hint').isVisible(), false);
  await page.click('#settings-btn');
  await page.click('#video-list .remove');
  assert.equal(await page.locator('#video-list li').count(), 0);
  await page.click('#settings-close');
  assert.equal(await page.locator('#start').isDisabled(), true);
});

step('session: start shows timer and plays, stop returns home', async page => {
  await page.click('#settings-btn');
  await page.fill('#url-input', VID);
  await page.click('#add-btn');
  await page.click('#settings-close');
  await page.click('#start');
  await page.waitForSelector('#session:not([hidden])');
  assert.equal(await page.isVisible('#home'), false);
  assert.match((await page.textContent('#remaining')).trim(), /^\d\d:\d\d$/);
  await page.waitForFunction(() => window.__yt && window.__yt.loaded.length === 1);
  assert.deepEqual(await page.evaluate(() => window.__yt.loaded), ['dQw4w9WgXcQ']);
  await page.click('#stop');
  await page.waitForSelector('#home:not([hidden])');
  assert.equal(await page.evaluate(() => window.__yt.stopped), 1);
});

step('session: unplayable video ends with message', async page => {
  await page.click('#start');
  await page.waitForFunction(() => window.__yt.loaded.length === 2);
  await page.evaluate(() => window.__yt.player.opts.events.onError({ data: 150 }));
  await page.waitForSelector('#home:not([hidden])');
  assert.equal((await page.textContent('#message')).trim(), '재생 가능한 영상이 없어요');
});

step('session: YouTube API load failure ends with message, then retries', async (page, { BASE, YT_STUB }) => {
  const ctx = page.context();
  await ctx.unroute('https://www.youtube.com/iframe_api');
  await ctx.route('https://www.youtube.com/iframe_api', r => r.abort());
  await page.goto(BASE + '?offline');
  await page.click('#start');
  await page.waitForSelector('#home:not([hidden])');
  assert.equal((await page.textContent('#message')).trim(), '영상을 불러올 수 없어요. 인터넷 연결을 확인하세요');
  await ctx.unroute('https://www.youtube.com/iframe_api');
  await ctx.route('https://www.youtube.com/iframe_api', r => r.fulfill({ contentType: 'text/javascript', body: YT_STUB }));
  await page.click('#start');
  await page.waitForSelector('#session:not([hidden])');
  await page.waitForFunction(() => window.__yt && window.__yt.loaded.length === 1);
  await page.click('#stop');
  await page.waitForSelector('#home:not([hidden])');
});

step('pwa: manifest loads and service worker is ready', async (page, { BASE }) => {
  const href = await page.getAttribute('link[rel=manifest]', 'href');
  assert.ok(href, 'manifest link missing');
  const res = await fetch(new URL(href, BASE));
  assert.equal(res.status, 200);
  const manifest = await res.json();
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.equal((await fetch(new URL(icon.src, new URL(href, BASE)))).status, 200);
  assert.equal(await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)), true);
});

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
let failed = 0;
try {
  await waitForServer();
  const browser = await chromium.launch();
  const context = await browser.newContext();
  await context.route('https://www.youtube.com/iframe_api', r => r.fulfill({ contentType: 'text/javascript', body: YT_STUB }));
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE);
  for (const [name, fn] of steps) {
    try { await fn(page, { BASE, VID, YT_STUB }); console.log(`ok - ${name}`); }
    catch (e) { failed++; console.log(`not ok - ${name}\n  ${e.message.split('\n')[0]}`); }
  }
  if (errors.length) { failed++; console.log('not ok - page errors: ' + errors.join(' | ')); }
  await browser.close();
} finally {
  server.kill();
}
console.log(failed ? `FAIL (${failed})` : 'PASS');
process.exit(failed ? 1 : 0);
