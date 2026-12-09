import { loadSettings, saveSettings, addVideo, removeVideo, setMinutes } from './storage.js';

const $ = id => document.getElementById(id);
const ERRORS = { invalid: '유튜브 링크가 아니에요', duplicate: '이미 등록된 영상이에요' };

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

render();
show('home');
