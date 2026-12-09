import { pickNext } from './playlist.js';
import { remainingMs, volumeAt } from './timer.js';

const intervalScheduler = {
  every(ms, fn) { const h = setInterval(fn, ms); return () => clearInterval(h); },
};

/**
 * One sleep session: plays random videos until durationMs passes, fading out at the end.
 * player: { load(id), setVolume(n), stop(), resume() }; wakeLock: { acquire(), release() } (both may reject).
 * onEnd(reason): "timeout" | "stopped" | "no-playable" | any reason passed to stop().
 */
export function createSession({
  ids, durationMs, player, wakeLock, onTick = () => {}, onEnd = () => {},
  now = Date.now, scheduler = intervalScheduler, rng = Math.random,
}) {
  let startMs = 0;
  let current = null;
  let failed = new Set();
  let active = false;
  let cancel = () => {};

  const quiet = p => Promise.resolve(p).catch(() => {});

  function playNext() {
    const untried = ids.filter(id => !failed.has(id));
    current = pickNext(untried.length ? untried : ids, current, rng);
    player.load(current);
  }

  function finish(reason) {
    if (!active) return;
    active = false;
    cancel();
    player.stop();
    quiet(wakeLock.release());
    onEnd(reason);
  }

  function tick() {
    if (!active) return;
    const left = remainingMs(startMs, durationMs, now());
    player.setVolume(volumeAt(left));
    onTick(left);
    if (left <= 0) finish('timeout');
  }

  return {
    start() {
      if (active) return;
      active = true;
      startMs = now();
      failed = new Set();
      quiet(wakeLock.acquire());
      player.setVolume(100);
      playNext();
      cancel = scheduler.every(500, tick);
      onTick(durationMs);
    },
    stop(reason = 'stopped') { finish(reason); },
    handleEnded() { if (active) { failed = new Set(); playNext(); } },
    handlePlaying() { failed = new Set(); },
    handleError() {
      if (!active) return;
      failed.add(current);
      if (failed.size >= ids.length) finish('no-playable');
      else playNext();
    },
    handleVisible() {
      if (!active) return;
      quiet(wakeLock.acquire());
      player.resume();
    },
    get active() { return active; },
  };
}
