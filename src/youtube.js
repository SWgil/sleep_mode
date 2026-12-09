const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be']);

/** Extract an 11-char YouTube video id from a link, or null. */
export function parseVideoId(input) {
  if (typeof input !== 'string') return null;
  let text = input.trim();
  if (!text) return null;
  if (!/^https?:\/\//i.test(text)) text = 'https://' + text;
  let url;
  try { url = new URL(text); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;
  let id = null;
  if (host.endsWith('youtu.be')) {
    id = url.pathname.split('/')[1];
  } else if (url.pathname === '/watch') {
    id = url.searchParams.get('v');
  } else {
    const m = url.pathname.match(/^\/(shorts|embed|live)\/([^/]+)/);
    if (m) id = m[2];
  }
  return id && ID_RE.test(id) ? id : null;
}
