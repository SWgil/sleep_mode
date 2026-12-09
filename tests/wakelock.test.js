import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWakeLock } from '../src/wakelock.js';

function fakeNav() {
  const nav = { pending: [], held: 0 };
  nav.wakeLock = {
    request: () => new Promise(resolve => nav.pending.push(() => {
      nav.held++;
      const s = { released: false, release: async () => { if (!s.released) { s.released = true; nav.held--; } } };
      resolve(s);
    })),
  };
  return nav;
}
const doc = { visibilityState: 'visible' };

test('release during a pending request does not leak the lock', async () => {
  const nav = fakeNav();
  const wl = createWakeLock(nav, doc);
  const acquiring = wl.acquire();
  await wl.release();
  nav.pending.shift()();
  await acquiring;
  assert.equal(nav.held, 0);
});

test('acquire then release holds then frees the lock', async () => {
  const nav = fakeNav();
  const wl = createWakeLock(nav, doc);
  const acquiring = wl.acquire();
  nav.pending.shift()();
  await acquiring;
  assert.equal(nav.held, 1);
  await wl.release();
  assert.equal(nav.held, 0);
});

test('missing API is a no-op', async () => {
  const wl = createWakeLock({}, doc);
  await wl.acquire();
  await wl.release();
});
