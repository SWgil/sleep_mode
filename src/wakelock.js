/**
 * Screen wake lock that never leaks: a release() that happens while a request is
 * still pending frees the lock as soon as the request resolves.
 */
export function createWakeLock(nav = navigator, doc = document) {
  let sentinel = null;
  let wanted = false;

  return {
    async acquire() {
      wanted = true;
      if (!nav.wakeLock || doc.visibilityState !== 'visible') return;
      if (sentinel && !sentinel.released) return;
      const s = await nav.wakeLock.request('screen');
      if (!wanted) { await s.release(); return; }
      sentinel = s;
    },
    async release() {
      wanted = false;
      const s = sentinel;
      sentinel = null;
      if (s && !s.released) await s.release();
    },
  };
}
