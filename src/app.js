import { loadSettings, saveSettings, addVideo, removeVideo, setMinutes } from './storage.js';
import { createSession } from './session.js';
import { formatRemaining } from './timer.js';

const $ = id => document.getElementById(id);
const ERRORS = { invalid: '유튜브 링크가 아니에요', duplicate: '이미 등록된 영상이에요' };
const END_MESSAGES = { 'no-playable': '재생 가능한 영상이 없어요' };

let settings = loadSettings(localStorage);

function update(next) {
  settings = next;
  saveSettings(localStorage, settings);
  render();
}

function show(screenId) {
  for (const id of ['home', 'settings', 'session']) $(id).hidden = id !== screenId;
}

function render() {
  const empty = settings.videos.length === 0;
  $('start').disabled = empty;
  $('empty-hint').hidden = !empty;
  $('minutes-input').value = settings.minutes;
  const list = $('video-list');
  list.replaceChildren(...settings.videos.map(v => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.src = `https://i.ytimg.com/vi/${v.id}/default.jpg`;
    img.alt = '';
    const label = document.createElement('span');
    label.className = 'vid';
    label.textContent = v.id;
    const remove = document.createElement('button');
    remove.className = 'remove text-btn';
    remove.textContent = '삭제';
    remove.addEventListener('click', () => update(removeVideo(settings, v.id)));
    li.append(img, label, remove);
    return li;
  }));
}

function addFromInput() {
  const { settings: next, error } = addVideo(settings, $('url-input').value);
  $('add-error').textContent = error ? ERRORS[error] : '';
  if (!error) { $('url-input').value = ''; update(next); }
}

$('settings-btn').addEventListener('click', () => { $('add-error').textContent = ''; show('settings'); });
$('settings-close').addEventListener('click', () => show('home'));
$('add-btn').addEventListener('click', addFromInput);
$('url-input').addEventListener('keydown', e => { if (e.key === 'Enter') addFromInput(); });
$('minutes-input').addEventListener('change', e => update(setMinutes(settings, e.target.value)));

// --- YouTube player (IFrame API), created on first start ---
let ytReady = null;
function loadYouTubeApi() {
  if (!ytReady) {
    ytReady = new Promise(resolve => {
      if (window.YT && window.YT.Player) return resolve(window.YT);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(window.YT); };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.append(tag);
    });
  }
  return ytReady;
}

let playerReady = null;
let session = null;
function getPlayer() {
  if (!playerReady) {
    playerReady = loadYouTubeApi().then(YT => new Promise(resolve => {
      const p = new YT.Player('player', {
        width: '100%', height: '100%',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
        events: {
          onReady: () => resolve(p),
          onStateChange: e => {
            if (!session) return;
            if (e.data === YT.PlayerState.ENDED) session.handleEnded();
            else if (e.data === YT.PlayerState.PLAYING) session.handlePlaying();
          },
          onError: () => session && session.handleError(),
        },
      });
    }));
  }
  return playerReady;
}

const playerAdapter = {
  load: id => getPlayer().then(p => p.loadVideoById(id)),
  setVolume: v => getPlayer().then(p => p.setVolume(v)),
  stop: () => getPlayer().then(p => p.stopVideo()),
};

// --- Screen wake lock ---
let sentinel = null;
const wakeLock = {
  async acquire() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    if (sentinel && !sentinel.released) return;
    sentinel = await navigator.wakeLock.request('screen');
  },
  async release() {
    const s = sentinel;
    sentinel = null;
    if (s && !s.released) await s.release();
  },
};

function startSleep() {
  if (!settings.videos.length || (session && session.active)) return;
  $('message').hidden = true;
  show('session');
  session = createSession({
    ids: settings.videos.map(v => v.id),
    durationMs: settings.minutes * 60000,
    player: playerAdapter,
    wakeLock,
    onTick: ms => { $('remaining').textContent = formatRemaining(ms); },
    onEnd: reason => {
      const msg = END_MESSAGES[reason];
      $('message').textContent = msg || '';
      $('message').hidden = !msg;
      show('home');
    },
  });
  session.start();
}

$('start').addEventListener('click', startSleep);
$('stop').addEventListener('click', () => session && session.stop());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && session) session.reacquireWakeLock();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

loadYouTubeApi();
render();
show('home');
