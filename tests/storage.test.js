import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, addVideo, removeVideo, setMinutes } from '../src/storage.js';

function fake(initial) {
  const data = new Map(initial === undefined ? [] : [['sleepmode.settings', initial]]);
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

test('load falls back to defaults for missing, broken or wrong-shaped data', () => {
  assert.deepEqual(loadSettings(fake()), { videos: [], minutes: 30 });
  assert.deepEqual(loadSettings(fake('{broken')), { videos: [], minutes: 30 });
  assert.deepEqual(loadSettings(fake('{"videos":"x"}')), { videos: [], minutes: 30 });
});
test('save then load round-trips', () => {
  const s = fake();
  const settings = { videos: [{ id: 'dQw4w9WgXcQ', url: 'https://youtu.be/dQw4w9WgXcQ' }], minutes: 45 };
  saveSettings(s, settings);
  assert.deepEqual(loadSettings(s), settings);
});
test('loaded defaults are a copy', () => {
  const a = loadSettings(fake());
  a.videos.push({ id: 'x', url: 'x' });
  assert.deepEqual(DEFAULT_SETTINGS.videos, []);
});
test('addVideo rejects invalid and duplicate links', () => {
  assert.equal(addVideo(DEFAULT_SETTINGS, 'nope').error, 'invalid');
  const r = addVideo(DEFAULT_SETTINGS, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(r.error, null);
  assert.deepEqual(r.settings.videos, [{ id: 'dQw4w9WgXcQ', url: 'https://youtu.be/dQw4w9WgXcQ' }]);
  assert.equal(DEFAULT_SETTINGS.videos.length, 0);
  const d = addVideo(r.settings, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(d.error, 'duplicate');
  assert.equal(d.settings.videos.length, 1);
});
test('removeVideo removes by id', () => {
  const r = addVideo(DEFAULT_SETTINGS, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(removeVideo(r.settings, 'dQw4w9WgXcQ').videos.length, 0);
});
test('setMinutes clamps, rounds and defaults', () => {
  assert.equal(setMinutes(DEFAULT_SETTINGS, 999).minutes, 180);
  assert.equal(setMinutes(DEFAULT_SETTINGS, 0).minutes, 1);
  assert.equal(setMinutes(DEFAULT_SETTINGS, 44.6).minutes, 45);
  assert.equal(setMinutes(DEFAULT_SETTINGS, 'abc').minutes, 30);
});
