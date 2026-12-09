import { parseVideoId } from './youtube.js';

export const STORAGE_KEY = 'sleepmode.settings';
export const DEFAULT_SETTINGS = Object.freeze({ videos: Object.freeze([]), minutes: 30 });

const defaults = () => ({ videos: [], minutes: DEFAULT_SETTINGS.minutes });

function clampMinutes(value) {
  const n = Number(value);
  if (value === '' || value === null || !Number.isFinite(n)) return DEFAULT_SETTINGS.minutes;
  return Math.min(180, Math.max(1, Math.round(n)));
}

export function loadSettings(storage) {
  let raw;
  try { raw = JSON.parse(storage.getItem(STORAGE_KEY)); } catch { return defaults(); }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.videos)) return defaults();
  const videos = raw.videos
    .filter(v => v && typeof v.id === 'string' && typeof v.url === 'string')
    .map(v => ({ id: v.id, url: v.url }));
  return { videos, minutes: clampMinutes(raw.minutes) };
}

export function saveSettings(storage, settings) {
  storage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function addVideo(settings, url) {
  const id = parseVideoId(url);
  if (!id) return { settings, error: 'invalid' };
  if (settings.videos.some(v => v.id === id)) return { settings, error: 'duplicate' };
  return { settings: { ...settings, videos: [...settings.videos, { id, url: url.trim() }] }, error: null };
}

export function removeVideo(settings, id) {
  return { ...settings, videos: settings.videos.filter(v => v.id !== id) };
}

export function setMinutes(settings, minutes) {
  return { ...settings, minutes: clampMinutes(minutes) };
}
