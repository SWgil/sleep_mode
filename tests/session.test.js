import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/session.js';

const MIN30 = 30 * 60000;

function setup({ ids = ['a', 'b'], durationMs = MIN30 } = {}) {
  const log = { loaded: [], volume: [], stopped: 0, acquired: 0, released: 0, ticks: [], ends: [] };
  let t = 1000;
  let tickFn = null;
  let cancelled = false;
  const session = createSession({
    ids,
    durationMs,
    rng: () => 0,
    now: () => t,
    player: { load: id => log.loaded.push(id), setVolume: v => log.volume.push(v), stop: () => log.stopped++, resume: () => log.resume && log.resume() },
    wakeLock: { acquire: async () => { log.acquired++; }, release: async () => { log.released++; } },
    scheduler: { every: (ms, fn) => { tickFn = fn; return () => { cancelled = true; }; } },
    onTick: ms => log.ticks.push(ms),
    onEnd: reason => log.ends.push(reason),
  });
  return {
    session, log,
    advance(ms) { t += ms; },
    tick() { if (!cancelled && tickFn) tickFn(); },
    get cancelled() { return cancelled; },
  };
}

test('start acquires wake lock and loads one video', () => {
  const s = setup();
  s.session.start();
  assert.equal(s.log.acquired, 1);
  assert.equal(s.log.loaded.length, 1);
  assert.ok(['a', 'b'].includes(s.log.loaded[0]));
});

test('volume fades in the last 10 seconds', () => {
  const s = setup();
  s.session.start();
  s.advance(MIN30 - 5000);
  s.tick();
  assert.equal(s.log.volume.at(-1), 50);
  assert.equal(s.log.ticks.at(-1), 5000);
});

test('timeout stops player, releases wake lock, ends once', () => {
  const s = setup();
  s.session.start();
  s.advance(MIN30);
  s.tick();
  s.tick();
  assert.equal(s.log.stopped, 1);
  assert.equal(s.log.released, 1);
  assert.deepEqual(s.log.ends, ['timeout']);
  assert.equal(s.cancelled, true);
});

test('ended video loads a different one', () => {
  const s = setup();
  s.session.start();
  const first = s.log.loaded[0];
  s.session.handleEnded();
  assert.equal(s.log.loaded.length, 2);
  assert.notEqual(s.log.loaded[1], first);
});

test('single video replays when it ends', () => {
  const s = setup({ ids: ['a'] });
  s.session.start();
  s.session.handleEnded();
  assert.deepEqual(s.log.loaded, ['a', 'a']);
});

test('all videos failing ends with no-playable', () => {
  const s = setup();
  s.session.start();
  s.session.handleError();
  assert.deepEqual(s.log.ends, []);
  s.session.handleError();
  assert.deepEqual(s.log.ends, ['no-playable']);
  assert.equal(s.log.released, 1);
});

test('a playing video resets the failure count', () => {
  const s = setup();
  s.session.start();
  s.session.handleError();
  s.session.handlePlaying();
  s.session.handleError();
  assert.deepEqual(s.log.ends, []);
});

test('stop ends with stopped and releases once', () => {
  const s = setup();
  s.session.start();
  s.session.stop();
  s.session.stop();
  assert.deepEqual(s.log.ends, ['stopped']);
  assert.equal(s.log.released, 1);
  assert.equal(s.log.stopped, 1);
});

test('events after end are ignored', () => {
  const s = setup();
  s.session.start();
  s.session.stop();
  s.session.handleEnded();
  s.session.handleError();
  assert.equal(s.log.loaded.length, 1);
  assert.deepEqual(s.log.ends, ['stopped']);
});

test('after failures, only untried videos are picked before giving up', () => {
  // rng 0 always picks the first allowed id; a and b fail, c must still be tried.
  const s = setup({ ids: ['a', 'b', 'c'] });
  s.session.start();
  s.session.handleError();
  s.session.handleError();
  assert.deepEqual(s.log.ends, []);
  assert.equal(s.log.loaded.at(-1), 'c');
});

test('becoming visible resumes playback and re-acquires the wake lock while active', () => {
  const s = setup();
  let resumed = 0;
  s.session.start();
  s.log.resume = () => resumed++;
  s.session.handleVisible();
  assert.equal(resumed, 1);
  assert.equal(s.log.acquired, 2);
  s.session.stop();
  s.session.handleVisible();
  assert.equal(resumed, 1);
  assert.equal(s.log.acquired, 2);
});
