'use strict';
const SAVE = 'novel-save-v1';           // сменить после правок сценария, если старые сохранения ломаются
const $ = id => document.getElementById(id);
const music = new Audio(); music.loop = true;
let story, source, scene, muted = false;

const store = {
  get() { try { return JSON.parse(localStorage.getItem(SAVE)); } catch { return null; } },
  set(v) { try { localStorage.setItem(SAVE, JSON.stringify(v)); } catch {} }
};
const empty = () => ({ bg: '', left: null, right: null, music: '', name: '', text: '' });

function applyTag(tag) {
  const [key, ...rest] = tag.split(':');
  const [a, b, c] = rest.join(':').trim().split(/\s+/);
  switch (key.trim()) {
    case 'bg': scene.bg = a; break;
    case 'char': {                       // # char: имя эмоция [left|right]
      const side = c || (scene.right?.name === a ? 'right' : 'left');
      for (const s of ['left', 'right']) if (scene[s]?.name === a) scene[s] = null;
      scene[side] = { name: a, mood: b };
      break;
    }
    case 'hide': for (const s of ['left', 'right']) if (a === 'all' || scene[s]?.name === a) scene[s] = null; break;
    case 'music': scene.music = a === 'stop' ? '' : a; break;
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
  if (scene.bg) $('bg').src = `assets/bg/${scene.bg}.jpg`;
  else $('bg').removeAttribute('src');
  for (const s of ['left', 'right']) {
    const ch = scene[s];
    if (!ch) { $(s).replaceChildren(); continue; }
    const img = new Image();
    img.src = `assets/char/${ch.name}_${ch.mood}.png`;
    img.alt = '';
    $(s).replaceChildren(img);
  }
  $('name').textContent = scene.name;
  $('text').textContent = scene.text;
  $('choices').replaceChildren(...story.currentChoices.map(choice => button(choice.text, () => {
    story.ChooseChoiceIndex(choice.index);
    advance();
  })));
  if (!story.canContinue && !story.currentChoices.length)
    $('choices').append(button('Сыграть ещё раз', () => start(null)));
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
  $('menu').hidden = true;
  if (save) {
    try { story.state.LoadJson(save.state); scene = save.scene; render(); return; }
    catch { return start(null); }
  }
  advance();
}

$('box').onclick = () => { if (story.canContinue) advance(); };
$('mute').onclick = () => { muted = !muted; music.muted = muted; $('mute').textContent = muted ? 'Звук: выкл' : 'Звук: вкл'; };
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
    $('new').onclick = () => start(null);
    $('continue').onclick = () => start(save);
  })
  .catch(e => { $('error').textContent = 'Не удалось загрузить: ' + e.message; });
