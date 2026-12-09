export const FADE_MS = 10000;

export function remainingMs(startMs, durationMs, nowMs) {
  return Math.max(0, startMs + durationMs - nowMs);
}

export function volumeAt(remaining, fadeMs = FADE_MS, base = 100) {
  if (remaining >= fadeMs) return base;
  return Math.max(0, Math.round((base * remaining) / fadeMs));
}

const pad = n => String(n).padStart(2, '0');

export function formatRemaining(ms) {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
