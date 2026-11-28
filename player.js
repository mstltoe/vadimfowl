'use strict';
const SAVE = 'novel-save-v2';           // сменить после правок сценария, если старые сохранения ломаются
const $ = id => document.getElementById(id);
const music = new Audio(); music.loop = true;
let story, source, scene, muted = false;
const sounds = new Set();

const store = {
  get() { try { return JSON.parse(localStorage.getItem(SAVE)); } catch { return null; } },
  set(v) { try { localStorage.setItem(SAVE, JSON.stringify(v)); } catch {} }
};
const empty = () => ({ bg: '', cam: 50, layers: [], chars: {}, fx: [], music: '', name: '', text: '' });

const POS = { left: 25, center: 50, right: 75 };   // центр персонажа, % ширины экрана
const CAM = { left: 0, center: 50, right: 100 };
const num = (v, table, def) => v === undefined ? def : table[v] ?? (Number.isFinite(+v) ? +v : def);

function applyTag(tag) {
  const [key, ...rest] = tag.split(':');
  const args = rest.join(':').trim().split(/\s+/);
  const [a, b, c] = args;
  switch (key.trim()) {
    case 'bg':
      if (scene.bg !== a) { scene.bg = a; scene.layers = []; scene.cam = 50; }
      break;
    case 'cam': scene.cam = num(a, CAM, 50); break;
    case 'layer':
      scene.layers = scene.layers.filter(n => n !== a);
      if (b !== 'off') scene.layers.push(a);
      break;
    case 'char':                          // # char: имя эмоция [left|center|right|число]
      scene.chars[a] = { mood: b, x: num(c, POS, scene.chars[a]?.x ?? 50) };
      break;
    case 'hide':
      if (a === 'all') scene.chars = {}; else delete scene.chars[a];
      break;
    case 'fx': scene.fx = a === 'none' ? [] : args; break;
    case 'music': scene.music = a === 'stop' ? '' : a; break;
    case 'toast': toast(rest.join(':').trim()); break;   // уведомление, не сохраняется
    case 'sfx': playSfx(a); break;        // разовый звук, в сохранение не пишется
  }
}

function playSfx(name) {
  if (muted) return;
  const sound = new Audio(`assets/sfx/${name}.mp3`);
  sounds.add(sound);
  sound.onended = () => sounds.delete(sound);
  sound.play().catch(() => {});
}

function toast(message) {
  const el = document.createElement('div');
  el.textContent = message;
  $('toasts').append(el);
  setTimeout(() => el.remove(), 3000);
}

// плавное появление и удаление элементов
function reveal(el) {
  const go = () => { el.getBoundingClientRect(); el.classList.add('show'); };
  el.decode ? el.decode().then(go, go) : go();
}
function fadeOut(el) {
  el.classList.remove('show');
  el.dataset.gone = '1';
  setTimeout(() => el.remove(), 600);
}
const alive = box => [...box.children].filter(el => !el.dataset.gone);

function image(src, key) {
  const img = new Image();
  img.src = src; img.alt = ''; img.dataset.key = key;
  return img;
}

// добавляет недостающие картинки и убирает лишние
function syncImages(box, folder, names, ext) {
  for (const el of alive(box)) if (!names.includes(el.dataset.key)) fadeOut(el);
  for (const n of names) {
    if (alive(box).some(el => el.dataset.key === n)) continue;
    const img = image(`assets/${folder}/${n}.${ext}`, n);
    box.append(img);
    reveal(img);
  }
}

function syncChars() {
  const box = $('chars');
  for (const el of alive(box)) if (!scene.chars[el.dataset.key]) fadeOut(el);
  for (const [name, ch] of Object.entries(scene.chars)) {
    let el = alive(box).find(e => e.dataset.key === name);
    if (!el) {
      el = document.createElement('div');
      el.className = 'char'; el.dataset.key = name; el.style.left = ch.x + '%';
      box.append(el);
      reveal(el);
    }
    el.style.left = ch.x + '%';
    if (el.dataset.mood === ch.mood) continue;
    el.dataset.mood = ch.mood;
    const old = [...el.children];
    const img = image(`assets/char/${name}_${ch.mood}.png`, ch.mood);
    el.append(img);
    reveal(img);
    setTimeout(() => old.forEach(o => o.remove()), 350);
  }
}

function playMusic() {
  if (!scene.music) { music.pause(); return; }
  const url = `assets/music/${scene.music}.mp3`;
  if (music.getAttribute('src') !== url) music.src = url;
  music.muted = muted;
  music.play().catch(() => {});
}

function render() {
  $('stage').style.setProperty('--cam', scene.cam + '%');
  syncImages($('bg'), 'bg', scene.bg ? [scene.bg] : [], 'jpg');
  syncImages($('layers'), 'layer', scene.layers, 'png');
  syncChars();
  $('world').classList.toggle('blur', scene.fx.includes('blur'));
  $('shade').classList.toggle('on', scene.fx.includes('dark'));
  $('name').textContent = scene.name;
  $('text').textContent = scene.text;
  $('choices').replaceChildren(...story.currentChoices.map(choice => button(choice.text, () => {
    story.ChooseChoiceIndex(choice.index);
    advance();
  })));
  if (!story.canContinue && !story.currentChoices.length)
    {
    const again = button('Повторить операцию', () => start(null));
    again.className = 'plain';
    $('choices').append(again);
  }
  playMusic();
}

function button(label, action) {
  const el = document.createElement('button');
  el.textContent = label;
  el.onclick = e => { e.stopPropagation(); action(); };
  return el;
}

function advance() {
  let line = '';
  while (!line && story.canContinue) {
    line = story.Continue().trim();
    story.currentTags.forEach(applyTag);
  }
  if (line) {
    const m = line.match(/^([^:]{1,24}):\s+(.*)$/);   // «Имя: реплика»
    scene.name = m ? m[1] : '';
    scene.text = m ? m[2] : line;
  }
  render();
  store.set({ state: story.state.ToJson(), scene });
}

function start(save) {
  story = new inkjs.Compiler(source).Compile();
  scene = empty();
  for (const id of ['bg', 'layers', 'chars', 'toasts']) $(id).replaceChildren();
  $('menu').hidden = true;
  if (save) {
    try { story.state.LoadJson(save.state); scene = save.scene; render(); return; }
    catch { return start(null); }
  }
  advance();
}

// тап в любом месте листает дальше; кнопки и меню исключены
$('stage').onclick = e => {
  if (e.target.closest('button, #menu')) return;
  if (story?.canContinue) advance();
};
$('mute').onclick = () => { muted = !muted; music.muted = muted; sounds.forEach(s => s.muted = muted); $('mute').textContent = muted ? 'Звук: выкл' : 'Звук: вкл'; };
document.addEventListener('visibilitychange', () => { if (document.hidden) music.pause(); else if (scene) playMusic(); });

$('continue').hidden = $('new').hidden = true;
fetch('story.ink', { cache: 'no-cache' })
  .then(r => { if (!r.ok) throw new Error('story.ink: ' + r.status); return r.text(); })
  .then(text => {
    source = text;
    new inkjs.Compiler(source).Compile();            // ошибки сценария видны сразу
    const save = store.get();
    $('new').hidden = false;
    $('continue').hidden = !save;
    $('new').textContent = save ? 'Начать операцию заново' : 'Начать операцию';
    $('new').onclick = () => start(null);
    $('continue').onclick = () => start(save);
  })
  .catch(e => { $('error').textContent = 'Не удалось загрузить: ' + e.message; });

// Полный экран: только на компьютере. В Telegram через его API (Bot API 8.0+), в браузере стандартный.
window.setupFullscreen = function () {
  const app = window.Telegram?.WebApp;
  const inTelegram = app && app.platform !== 'unknown';
  const button = $('full');
  if (['ios', 'android', 'android_x'].includes(app?.platform) || matchMedia('(pointer: coarse)').matches) { button.hidden = true; return; }
  const supported = inTelegram ? app.isVersionAtLeast('8.0') : document.fullscreenEnabled;
  const active = () => inTelegram ? app.isFullscreen : !!document.fullscreenElement;
  const label = () => { button.textContent = active() ? 'Свернуть' : 'Во весь экран'; };
  button.hidden = !supported;
  if (!supported) return;
  button.onclick = () => {
    if (inTelegram) active() ? app.exitFullscreen() : app.requestFullscreen();
    else (active() ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  };
  if (inTelegram) app.onEvent('fullscreenChanged', label);
  else document.addEventListener('fullscreenchange', label);
  label();
};
// скрипт Telegram грузится асинхронно: если он не придёт, кнопка всё равно появится в обычном браузере
setupFullscreen();
