'use strict';
// «Вадим Фаул»: плеер сценария story.ink.
// Разделы: настройки и состояние → теги → сцена → звук → ход истории → меню →
//          управление → предзагрузка → платформа → запуск.


// ========== Настройки и состояние ==========

// --- Что можно менять без чтения остального кода ---
const SAVE = 'novel-save-v2';           // сменить после правок сценария, если старые сохранения ломаются
const DARK = 1.2;                       // сколько секунд держится темнота при смене фона

// где стоят персонажи
const POS = { left: 25, center: 50, right: 75 };   // центр персонажа, % ширины экрана
const CAM = { left: 0, center: 50, right: 100 };    // слова для # cam: точка фона (% его ширины), которую камера ставит в центр
const CAM_TIME = 1.5;                               // секунд на движение камеры, если в теге время не указано
// звонки: имя начинается с zvonok
const isCall = name => name.startsWith('zvonok');
// иконки статов: название в уведомлении → файл в ui/stats/ (webp или png, без расширения).
// Строка уведомления вида «Улики +1» или «Азарт −2» показывается с иконкой.
const STAT_ICONS = {
  'Улики': 'clues',
  'Азарт': 'thrill',
  'Команда': 'team',
  'Софи': 'sofi',
};
// место по умолчанию: имена с этих начал слева (все Вадимы), остальные справа
const LEFT_SIDE = ['primdominus', 'vadim'];
const OVERHANG = 0.1;                   // на вертикальном экране спрайт может выступать за край на эту долю своей ширины
const CALL_WIDTH = 0.85;                // звонок: наибольший размер квадрата, доля ширины экрана
const CALL_TOP = 12;                    // звонок: верх квадрата, % высоты экрана (там же стоит макушка обычных спрайтов); сверху добавляется ещё половина его высоты, если есть место
const homeOf = name => LEFT_SIDE.some(start => name.startsWith(start)) ? POS.left : POS.right;
// в каких форматах искать картинки: по порядку, первый найденный побеждает
const FORMATS = { bg: ['webp', 'jpg', 'png'], layer: ['webp', 'png'], char: ['webp', 'png'], zvonok: ['webp', 'png'], item: ['webp', 'png'] };

// --- Служебное ---
const $ = id => document.getElementById(id);
// времена анимаций заданы в style.css (--t-*), чтобы не расходились с переходами
const cssTime = (name, fallback) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) * 1000 || fallback;
const T = {
  veilIn: cssTime('--t-veil-in', 500), veilOut: cssTime('--t-veil-out', 700),
  toast: cssTime('--t-toast', 3000), gone: cssTime('--t-gone', 1000), leave: cssTime('--t-leave', 750),
};

// игра
let story, source, scene;
let desktop = false;
let blackout = 0, busy = false, camSnap = false;    // затемнение между локациями
let toasts = [];                   // уведомления текущей реплики

// звук
const music = new Audio(); music.loop = true;
let volume = 1;               // меняется только на компьютере
let muted = false;
const sounds = new Set();

const store = {
  get() { try { return JSON.parse(localStorage.getItem(SAVE)); } catch { return null; } },
  set(v) { try { localStorage.setItem(SAVE, JSON.stringify(v)); } catch {} }
};
const empty = () => ({ bg: '', cam: 50, layers: [], chars: {}, fx: [], music: '', name: '', text: '' });

const wait = ms => new Promise(done => setTimeout(done, ms));


// ========== Теги сценария ==========

const num = (v, table, def) => v === undefined ? def : table[v] ?? (Number.isFinite(+v) ? +v : def);

// Обработчики тегов. Каждый получает: a, b, c — первые три слова, args — все слова, rest — сырой текст после «:».
const TAGS = {
  // # bg: имя [секунды темноты | cut] [cam=точка]
  // cam=точка: камера сразу стоит в этой точке фона (0..100 или left/center/right), а не в центре
  bg({ a, b, args }) {
    const cam = args.find(w => w.startsWith('cam='))?.slice(4);
    if (scene.bg === a) { if (cam) TAGS.cam({ a: cam, args: [cam] }); return; }   // тот же фон: камера просто едет
    // новая локация: экран гаснет, персонажи прошлой сцены уходят. cut — смена без затемнения
    scene.bg = a; scene.layers = []; scene.cam = num(cam, CAM, 50); scene.camFrom = undefined; scene.camTime = 0; camSnap = true; scene.chars = {};
    if (b !== 'cut') blackout = Math.max(blackout, num(b?.startsWith('cam=') ? undefined : b, {}, DARK));
  },
  // # cam: точка [секунды]            камера едет к точке фона (0..100 % его ширины, left/center/right тоже можно)
  // # cam: от > до [секунды]           сначала ставится в «от», затем плавно едет к «до»
  // Точка ставится в центр кадра, насколько позволяют края: пустоты за границей фона не бывает.
  cam({ a, b, c, args }) {
    const pan = b === '>', time = pan ? args[3] : b;
    scene.camFrom = pan ? num(a, CAM, 50) : undefined;
    scene.cam = num(pan ? c : a, CAM, 50);
    scene.camTime = time !== undefined && Number.isFinite(+time) ? +time : CAM_TIME;
    if (camSnap && !pan) scene.camTime = 0;   // сразу после смены фона камера не «доезжает», а стоит на месте
  },
  layer({ a, b }) {
    scene.layers = scene.layers.filter(n => n !== a);
    if (b !== 'off') scene.layers.push(a);
  },
  // # char: имя эмоция [left|center|right|число] [once]
  char({ a, b, c, args }) {
    const pos = c === 'once' ? undefined : c;
    scene.chars[a] = { mood: b, x: num(pos, POS, scene.chars[a]?.x ?? homeOf(a)), once: args.slice(2).includes('once') };
  },
  hide({ a }) { if (a === 'all') scene.chars = {}; else delete scene.chars[a]; },
  fx({ a, b, args }) {
    if (a === 'blackout') blackout = num(b, {}, DARK);   // затемнение без смены фона; не сохраняется
    else scene.fx = a === 'none' ? [] : args;            // blur, dark, rec — в любом сочетании
  },
  music: ({ a }) => { scene.music = a === 'stop' ? '' : a; },
  // # item: файл ; подпись ; текст кнопки
  item({ rest }) {
    const [file, text = '', action] = rest.join(':').split(';').map(s => s.trim());
    scene.item = { file, text, action: action || 'Принять' };
  },
  toast: ({ rest }) => { toasts.push(rest.join(':').trim()); },   // уведомление, не сохраняется
  sfx: ({ a }) => playSfx(a),                                      // разовый звук, в сохранение не пишется
};

function applyTag(tag) {
  const [key, ...rest] = tag.split(':');
  const args = rest.join(':').trim().split(/\s+/);
  TAGS[key.trim()]?.({ a: args[0], b: args[1], c: args[2], args, rest });
}


// ========== Сцена: фон, слои, персонажи ==========

// плавное появление и удаление элементов
function reveal(el) {
  const go = () => { el.getBoundingClientRect(); el.classList.add('show'); };
  el.decode ? el.decode().then(go, go) : go();
}
function fadeOut(el) {
  el.classList.remove('show');
  el.dataset.gone = '1';
  setTimeout(() => el.remove(), T.gone);
}
const alive = box => [...box.children].filter(el => !el.dataset.gone);

function image(src, key) {
  const img = new Image();
  img.src = src; img.alt = ''; img.dataset.key = key;
  return img;
}

// Адреса картинки по порядку: сначала лёгкий webp, затем остальные форматы.
// Расширение можно указать прямо в теге (# bg: zal.jpg) — тогда ищется только оно.
function imageUrls(folder, name) {
  if (/\.\w+$/.test(name)) return [`assets/${folder}/${name}`];
  // сервер различает регистр букв: если vadim_Uhmilka нет, пробуем vadim_uhmilka
  const names = folder === 'char' || folder === 'zvonok' ? [...new Set([name, name.toLowerCase()])] : [name];
  return names.flatMap(n => FORMATS[folder].map(ext => `assets/${folder}/${n}.${ext}`));
}
const statIconUrls = file => /\.\w+$/.test(file) ? [`ui/stats/${file}`] : ['webp', 'png'].map(ext => `ui/stats/${file}.${ext}`);

// какой адрес из списка уже сработал: чтобы не искать повторно несуществующие файлы
const found = new Map();
const knownFirst = urls => found.has(urls[0]) ? [found.get(urls[0]), ...urls] : urls;

// Пробуем адреса по очереди. Если не нашёлся ни один, вызывается missing: по умолчанию картинка
// убирается, чтобы не было значка битой картинки. В консоли остаётся, какой файл искали.
function withFallback(img, urls, missing = () => img.remove()) {
  const list = knownFirst(urls);
  let i = 0;
  img.addEventListener('load', () => found.set(urls[0], list[i]), { once: true });
  img.onerror = () => {
    if (++i < list.length) { img.src = list[i]; return; }
    img.onerror = null;
    if (!urls[0].startsWith('ui/') || urls[0].startsWith('ui/stats/')) console.warn('Нет файла:', urls.join(' или '));
    missing();
  };
  img.src = list[0];
}

// добавляет недостающие картинки и убирает лишние
function syncImages(box, folder, names) {
  for (const el of alive(box)) if (!names.includes(el.dataset.key)) fadeOut(el);
  for (const n of names) {
    if (alive(box).some(el => el.dataset.key === n)) continue;
    const img = image('', n);
    box.append(img);
    img.onload = () => reveal(img);
    withFallback(img, imageUrls(folder, n));
  }
}

// звонки: квадратная картинка из assets/zvonok/, висит над окном реплики
function placeCalls() {
  const stage = $('stage'), top = $('box').offsetTop;
  // Верх квадрата: на уровне голов обычных спрайтов плюс половина его высоты, если под окном реплики хватает места.
  const y0 = stage.clientHeight * CALL_TOP / 100;
  const size = Math.max(80, Math.min(stage.clientWidth * CALL_WIDTH, 560, top - 8 - y0));
  const y = y0 + Math.max(0, Math.min(size / 2, top - 8 - y0 - size));
  stage.style.setProperty('--call-size', size + 'px');
  stage.style.setProperty('--call-top', y + 'px');
}
new ResizeObserver(placeCalls).observe($('box'));
new ResizeObserver(placeCalls).observe($('stage'));

// квадрат звонка не должен вылезать за край экрана
const leftOf = (name, x) => isCall(name)
  ? `clamp(calc(var(--call-size, 260px) / 2), ${x}%, calc(100% - var(--call-size, 260px) / 2))`
  : `calc(${x}% + var(--shift, 0px))`;   // --shift: сдвиг внутрь экрана для широких спрайтов (fitChars)

// Видимая часть спрайта по ширине (доли 0..1 от ширины картинки, без прозрачных полей). Считается один раз на файл.
const extents = new Map();
function contentOf(img) {
  const key = img.currentSrc || img.src;
  if (!extents.has(key)) {
    let res = [0, 1];
    try {
      const w = 160, h = Math.max(1, Math.round(w * img.naturalHeight / img.naturalWidth));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(img, 0, 0, w, h);
      const px = cx.getImageData(0, 0, w, h).data;
      let l = w, r = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 20) { if (x < l) l = x; if (x > r) r = x; }
      if (r >= l) res = [l / w, (r + 1) / w];
    } catch {}
    extents.set(key, res);
  }
  return extents.get(key);
}

// Широкий спрайт не должен уходить за край экрана: его видимая часть сдвигается внутрь.
// Допуск на выступ — OVERHANG (только вертикальный экран). Если спрайт шире экрана с допуском, он встаёт по центру. Остальные спрайты не затрагиваются.
function fitChars() {
  const stageW = $('stage').clientWidth;
  for (const el of $('chars').children) {
    const ch = scene?.chars[el.dataset.key];
    if (el.classList.contains('call') || el.dataset.gone || !ch) continue;
    const img = [...el.children].reverse().find(i => !i.classList.contains('leaving') && i.naturalWidth);
    if (!img) continue;
    const scale = Math.min(el.offsetHeight / img.naturalHeight, el.offsetWidth / img.naturalWidth);
    const full = img.naturalWidth * scale, [l, r] = contentOf(img);
    const left = ch.x / 100 * stageW - full / 2 + l * full, right = ch.x / 100 * stageW - full / 2 + r * full;
    // на вертикальном экране фигура может выступать за край на OVERHANG своей видимой ширины
    const lim = innerHeight > innerWidth ? OVERHANG * (right - left) : 0;
    let shift = 0;
    if (right - left >= stageW + 2 * lim) shift = stageW / 2 - (left + right) / 2;
    else if (left < -lim) shift = -lim - left;
    else if (right > stageW + lim) shift = stageW + lim - right;
    const first = el.style.getPropertyValue('--shift') === '';
    if (first) el.style.transition = 'opacity .6s ease';   // при появлении фигура не должна «доезжать» до места
    el.style.setProperty('--shift', Math.round(shift) + 'px');
    if (first) { el.getBoundingClientRect(); el.style.transition = ''; }
  }
}
new ResizeObserver(() => fitChars()).observe($('stage'));

function syncChars() {
  const box = $('chars');
  for (const el of alive(box)) if (!scene.chars[el.dataset.key]) fadeOut(el);
  for (const [name, ch] of Object.entries(scene.chars)) {
    let el = alive(box).find(e => e.dataset.key === name);
    if (!el) {
      el = document.createElement('div');
      el.className = isCall(name) ? 'char call' : 'char'; el.dataset.key = name; el.style.left = leftOf(name, ch.x);
      box.append(el);
      reveal(el);
    }
    el.style.left = leftOf(name, ch.x);
    fitChars();
    if (el.dataset.mood === ch.mood) continue;
    el.dataset.mood = ch.mood;
    const old = [...el.children];
    const img = image('', ch.mood);
    img.onload = () => { reveal(img); fitChars(); };
    withFallback(img, imageUrls(isCall(name) ? 'zvonok' : 'char', `${name}_${ch.mood}`));
    el.append(img);
    // старая эмоция растворяется, пока проявляется новая
    old.forEach(o => o.classList.add('leaving'));
    setTimeout(() => old.forEach(o => o.remove()), T.leave);
  }
}


// ========== Сцена: камера ==========

// Фон масштабируется по высоте экрана и обрезается по бокам. Видимая доля ширины фона: v.
// Чтобы точка f оказалась в центре, левый край кадра ставится в f − v/2 и зажимается в [0, 1 − v];
// object-position принимает долю этого запаса.
function camPos(f) {
  const img = $('bg').querySelector('img:not([data-gone])');
  const aspect = img?.naturalWidth ? img.naturalWidth / img.naturalHeight : 16 / 9;
  const { width, height } = $('stage').getBoundingClientRect();
  const v = Math.min(1, width / height / aspect);
  if (v >= 1) return 50;
  return Math.min(1, Math.max(0, (f / 100 - v / 2) / (1 - v))) * 100;
}

let camKey = '';
function applyCam(instant) {
  const stage = $('stage');
  const set = (f, sec) => {
    stage.style.setProperty('--cam-time', sec + 's');
    stage.style.setProperty('--cam', camPos(f) + '%');
  };
  if (!scene) return;                                      // загрузочный экран: сцены ещё нет
  if (instant) { set(scene.cam, 0); return; }              // размер окна изменился: без анимации
  const from = scene.camFrom, time = scene.camTime ?? CAM_TIME;
  scene.camFrom = undefined;                               // проезд проигрывается один раз
  const key = [scene.bg, scene.cam, from, time].join();
  if (key === camKey) return;
  camKey = key;
  if (from !== undefined) { set(from, 0); stage.getBoundingClientRect(); }
  set(scene.cam, time);
}
new ResizeObserver(() => applyCam(true)).observe($('stage'));


// ========== Сцена: окно реплики, предмет, уведомления, затемнение ==========

function render() {
  applyCam();
  syncImages($('bg'), 'bg', scene.bg ? [scene.bg] : []);
  syncImages($('layers'), 'layer', scene.layers);
  syncChars();
  $('scenery').classList.toggle('blur', scene.fx.includes('blur'));
  $('shade').classList.toggle('on', scene.fx.includes('dark'));
  $('rec').classList.toggle('on', scene.fx.includes('rec'));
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
  camSnap = false;
  placeCalls();
  showItem();
  playMusic();
}

function showItem() {
  const item = scene.item;
  $('item').hidden = !item;
  if (!item) return;
  const picture = $('item-image');
  if (picture.dataset.key !== item.file) {
    picture.dataset.key = item.file;
    picture.hidden = false;
    // элемент один на все предметы, поэтому не удаляем его, а прячем
    withFallback(picture, imageUrls('item', item.file), () => { picture.hidden = true; delete picture.dataset.key; });
  }
  $('item-text').textContent = item.text;
  $('item-button').textContent = item.action;
}

$('item-button').onclick = e => {
  e.stopPropagation();
  scene.item = null;
  $('item').hidden = true;
  store.set({ state: story.state.ToJson(), scene });
};

function button(label, action) {
  const el = document.createElement('button');
  el.textContent = label;
  el.onclick = e => { e.stopPropagation(); action(); };
  return el;
}

// «Улики +1» → иконка из STAT_ICONS; иначе null
function statIcon(line) {
  const m = line.match(/^(.+?)\s*[+\-−–]\s*\d+$/);
  return m ? STAT_ICONS[m[1].trim()] ?? null : null;
}

function toast(message) {
  const el = document.createElement('div');
  for (const line of message.split(';').map(s => s.trim())) {   // «;» переносит строку
    const row = document.createElement('p');
    const icon = statIcon(line);
    if (icon) {
      row.className = 'stat';
      const img = image('', icon);
      withFallback(img, statIconUrls(icon));   // файла нет — останется только текст
      row.append(img);
    }
    row.append(line);
    el.append(row);
  }
  $('toasts').append(el);
  setTimeout(() => el.remove(), T.toast);
}

// новый фон загрузился (или не нашёлся); дольше limit не ждём, чтобы экран не завис в темноте
function bgReady(limit) {
  const img = alive($('bg')).find(el => el.dataset.key === scene.bg);
  if (!img || img.naturalWidth) return Promise.resolve();
  return Promise.race([new Promise(done => img.addEventListener('load', done, { once: true })), wait(limit)]);
}

// переход между локациями: экран гаснет, сцена меняется в темноте, потом проявляется
async function throughDark(seconds, change) {
  busy = true;
  $('box').inert = true;                    // старые кнопки выбора нельзя нажать и с клавиатуры
  $('veil').classList.add('on');
  await wait(T.veilIn);
  change();
  await Promise.all([wait(seconds * 1000), bgReady(3000)]);
  $('veil').classList.remove('on');
  await wait(T.veilOut);
  $('box').inert = false;
  busy = false;
}


// ========== Звук ==========

function playSfx(name) {
  if (muted) return;
  const sound = new Audio(`assets/sfx/${name}.mp3`);
  sound.volume = volume;
  sounds.add(sound);
  sound.onended = () => sounds.delete(sound);
  sound.play().catch(() => {});
}

// Плавная смена музыки: старый трек затихает, новый нарастает. gain — доля от выбранной громкости.
// iPhone не даёт странице менять громкость, там трек переключается сразу.
const canFade = (() => { const a = new Audio(); a.volume = .5; return a.volume === .5; })();
let gain = 1, fadeTimer, wanted = null;
const applyVolume = () => { music.volume = Math.min(1, Math.max(0, volume * gain)); };

function fade(to, ms, done) {
  clearInterval(fadeTimer);
  const from = gain, began = Date.now();
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (Date.now() - began) / ms);
    gain = from + (to - from) * k;
    applyVolume();
    if (k === 1) { clearInterval(fadeTimer); done?.(); }
  }, 30);
}

function stopMusic() { clearInterval(fadeTimer); wanted = null; music.pause(); }

function playMusic() {
  const url = scene.music ? `assets/music/${scene.music}.mp3` : '';
  const current = music.getAttribute('src');
  music.muted = muted;
  if (!canFade) {
    if (!url) { music.pause(); return; }
    if (current !== url) music.src = url;
    music.play().catch(() => {});
    return;
  }
  if (url === wanted && (!url || !music.paused)) return;      // уже играет или уже переключаемся
  wanted = url;
  if (!url) { fade(0, 900, () => music.pause()); return; }
  const rise = () => { music.play().catch(() => {}); fade(1, 1200); };
  const swap = () => { music.src = url; gain = 0; applyVolume(); rise(); };
  if (current === url) { if (music.paused) { gain = 0; applyVolume(); } rise(); }
  else if (!current || music.paused) swap();
  else fade(0, 900, swap);
}

function updateSound() {
  music.muted = muted;
  applyVolume();
  sounds.forEach(s => { s.muted = muted; s.volume = volume; });
  const silent = muted || volume === 0;
  $('mute').dataset.level = silent ? 'off' : volume <= .5 ? 'low' : 'high';
  $('mute').textContent = desktop ? 'Звук' : muted ? 'Звук: выкл' : 'Звук: вкл';
  $('level').value = Math.round(volume * 100);
  $('off').textContent = silent ? 'Включить' : 'Выключить';
}


// ========== Ход истории ==========

// Реплика — это строка «Имя: текст», над которой стоит # char: (или # say для реплики без спрайта).
// Без такого тега строка — повествование, даже если в ней есть двоеточие.
const SPEECH_TAG = /^\s*(char|say)\s*(:|$)/;

// Персонаж на экране только на своей реплике: у каждой реплики свой # char, поэтому # hide не нужен.
// # char — остаётся этот персонаж, остальные уходят; любая другая строка (повествование, # say) — уходят все.
function showOnlySpeaker(tags) {
  const speakers = tags.filter(t => /^\s*char\s*:/.test(t)).map(t => t.split(':')[1].trim().split(/\s+/)[0]);
  for (const name of Object.keys(scene.chars)) if (!speakers.includes(name)) delete scene.chars[name];
}

function advance() {
  let line = '', speech = false;
  // персонажи с once уходят, когда игрок листает дальше
  for (const [name, ch] of Object.entries(scene.chars)) if (ch.once) delete scene.chars[name];
  while (!line && story.canContinue) {
    line = story.Continue().trim();
    const tags = story.currentTags;
    tags.forEach(applyTag);
    speech = tags.some(t => SPEECH_TAG.test(t));
    showOnlySpeaker(tags);
  }
  if (line) {
    const m = speech && line.match(/^([^:]{1,40}):\s+(.*)$/);   // «Имя: реплика»
    scene.name = m ? m[1] : '';
    scene.text = m ? m[2] : line;
  }
  store.set({ state: story.state.ToJson(), scene });
  const notes = toasts.splice(0), seconds = blackout;
  blackout = 0;
  if (!seconds) { render(); notes.forEach(toast); return; }
  throughDark(seconds, render).then(() => notes.forEach(toast));   // уведомления после темноты, иначе их не увидеть
}

function start(save) {
  story = new inkjs.Compiler(source).Compile();
  scene = empty();
  for (const id of ['bg', 'layers', 'chars', 'toasts']) $(id).replaceChildren();
  $('menu').hidden = true;
  $('item').hidden = true;
  playing.set(true);
  document.activeElement?.blur();
  if (save) {
    try { story.state.LoadJson(save.state); scene = save.scene; render(); return; }
    catch { return start(null); }
  }
  advance();
}


// ========== Меню ==========

const inGame = () => $('menu').hidden;

// «идёт игра» живёт до закрытия вкладки: F5 продолжает историю, новый запуск открывает меню
const PLAYING = 'novel-playing';
const playing = {
  get() { try { return sessionStorage.getItem(PLAYING) === '1'; } catch { return false; } },
  set(on) { try { on ? sessionStorage.setItem(PLAYING, '1') : sessionStorage.removeItem(PLAYING); } catch {} }
};

function showMenu() {
  const save = store.get();
  $('continue').hidden = !save;
  $('new').hidden = false;
  $('new').textContent = save ? 'Начать операцию заново' : 'Начать операцию';
  $('menu').hidden = false;
}

$('home').onclick = () => {
  playing.set(false);
  stopMusic();
  sounds.forEach(s => s.pause());
  sounds.clear();
  openVolume(false);
  showMenu();
};


// ========== Управление ==========

// тап в любом месте листает дальше; кнопки и меню исключены
$('stage').onclick = e => {
  if (busy || e.target.closest('button, #menu, #item, #volume')) return;
  if (story?.canContinue) advance();
};

document.addEventListener('visibilitychange', () => { if (document.hidden) music.pause(); else if (scene && inGame()) playMusic(); });
// после перезагрузки браузер не включает звук сам: запускаем музыку по первому касанию или клавише
for (const type of ['pointerup', 'keydown'])
  document.addEventListener(type, () => { if (scene && inGame() && scene.music && music.paused) playMusic(); });

// пробел листает историю
// после клика мышью или тапа кнопка не должна держать фокус, иначе пробел достаётся ей
document.addEventListener('click', e => { if (e.detail) e.target.closest('button')?.blur(); }, true);
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || !story || !inGame()) return;
  // кнопку, выбранную клавишей Tab, и ползунок не перехватываем
  if (e.target.matches('button:focus-visible, input')) return;
  e.preventDefault();
  if (!e.repeat && !busy && $('item').hidden && story.canContinue) advance();
});

$('continue').hidden = $('new').hidden = true;


// ========== Предзагрузка ==========

// Список файлов берётся из самих тегов story.ink, отдельно его вести не нужно.
function storyAssets(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const images = new Map(), audio = new Set();
  const add = urls => images.set(urls[0], urls);
  for (const [, key, value] of code.matchAll(/#\s*(bg|layer|char|item|music|sfx)\s*:([^#\n{}|\[\]]*)/g)) {
    const [a, b] = key === 'item' ? [value.split(';')[0].trim()] : value.trim().split(/\s+/);
    if (!a) continue;
    if (key === 'bg' || key === 'layer' || key === 'item') add(imageUrls(key, a));
    else if (key === 'char') {
      if (!b) continue;
      add(imageUrls(isCall(a) ? 'zvonok' : 'char', `${a}_${b}`));
    } else if (a !== 'stop') audio.add(`assets/${key}/${a}.mp3`);
  }
  add(['ui/crest.svg']);
  add(['ui/cover.jpg']);
  for (const file of Object.values(STAT_ICONS)) add(statIconUrls(file));
  return { images: [...images.values()], audio: [...audio] };
}

const kept = [];                        // держим ссылки, чтобы браузер не выбросил картинки из памяти
function loadImage(urls) {
  return new Promise(done => {
    const img = new Image();
    const timer = setTimeout(done, 20000);          // зависший файл не должен держать всю загрузку
    const end = () => { clearTimeout(timer); done(); };
    img.onload = () => { kept.push(img); end(); };
    withFallback(img, urls, end);
  });
}

async function preload(text) {
  const { images, audio } = storyAssets(text);
  let count = 0;
  const step = () => {
    count++;
    $('loaded').textContent = `${count} из ${images.length}`;
    $('fill').style.transform = `scaleX(${count / images.length})`;
  };
  const queue = [...images];
  const worker = async () => { while (queue.length) { await loadImage(queue.shift()); step(); } };
  const all = Promise.all(Array.from({ length: 6 }, worker));
  // медленная сеть: через 15 секунд можно войти, не дожидаясь конца
  const skip = new Promise(done => { $('skip').onclick = done; });
  const timer = setTimeout(() => { $('skip').hidden = false; }, 15000);
  await Promise.race([all, skip]);
  clearTimeout(timer);
  // звук не задерживает вход: докачивается фоном по одному файлу
  all.then(async () => { for (const url of audio) await fetch(url).then(r => r.blob()).catch(() => {}); });
}


// ========== Платформа: полный экран и громкость ==========

// Звук. Телефон: кнопка вкл/выкл. Компьютер: панель с ползунком, открывается наведением или кликом.
const SOUND = 'novel-sound';
let closing;
const openVolume = open => { clearTimeout(closing); $('volume').hidden = !open; $('mute').setAttribute('aria-expanded', open); };
const leaveVolume = () => { clearTimeout(closing); closing = setTimeout(() => openVolume(false), 300); };
const saveSound = () => { try { localStorage.setItem(SOUND, JSON.stringify({ volume, muted })); } catch {} };

function setupSound() {
  const platform = window.Telegram?.WebApp?.platform;
  desktop = !['ios', 'android', 'android_x'].includes(platform) && matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (desktop) {
    try {
      const saved = JSON.parse(localStorage.getItem(SOUND));
      if (saved) { volume = Math.min(1, Math.max(0, +saved.volume)); muted = !!saved.muted; }
    } catch {}
  } else openVolume(false);
  for (const el of [$('mute'), $('volume')]) {
    el.onpointerenter = e => { if (desktop && e.pointerType === 'mouse') openVolume(true); };
    el.onpointerleave = e => { if (desktop && e.pointerType === 'mouse') leaveVolume(); };
  }
  $('mute').onclick = e => {
    if (!desktop) { muted = !muted; updateSound(); return; }
    // мышь уже открыла панель наведением: клик не должен её закрыть
    openVolume(e.pointerType === 'mouse' ? true : $('volume').hidden);
  };
  $('level').oninput = () => { volume = $('level').value / 100; muted = false; updateSound(); saveSound(); };
  $('off').onclick = () => {
    if (muted || volume === 0) { muted = false; if (volume === 0) volume = .5; } else muted = true;
    updateSound(); saveSound();
  };
  updateSound();
}

document.addEventListener('pointerdown', e => { if (!e.target.closest('#mute, #volume')) openVolume(false); });

// Полный экран: только на компьютере. В Telegram через его API (Bot API 8.0+), в браузере стандартный.
window.setupFullscreen = function () {
  setupSound();                                   // платформа известна после загрузки скрипта Telegram
  const app = window.Telegram?.WebApp;
  const inTelegram = app && app.platform !== 'unknown';
  const button = $('full');
  if (['ios', 'android', 'android_x'].includes(app?.platform) || matchMedia('(pointer: coarse)').matches) { button.hidden = true; return; }
  const supported = inTelegram ? app.isVersionAtLeast('8.0') : document.fullscreenEnabled;
  const active = () => inTelegram ? app.isFullscreen : !!document.fullscreenElement;
  const label = () => { button.textContent = active() ? 'Свернуть' : 'Во весь экран'; button.dataset.on = active() ? '1' : ''; };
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


// ========== Запуск ==========

// скрипт Telegram грузится асинхронно: если он не придёт, кнопки всё равно настроятся для браузера.
// Когда придёт, index.html вызовет setupFullscreen ещё раз.
setupFullscreen();

fetch('story.ink', { cache: 'no-cache' })
  .then(r => { if (!r.ok) throw new Error('story.ink: ' + r.status); return r.text(); })
  .then(async text => {
    source = text;
    new inkjs.Compiler(source).Compile();            // ошибки сценария видны сразу
    await preload(text);
    $('loader').hidden = true;
    $('new').onclick = () => start(null);
    $('continue').onclick = () => start(store.get());
    showMenu();
    if (playing.get() && store.get()) start(store.get());
  })
  .catch(e => { $('loader').hidden = true; $('error').textContent = 'Не удалось загрузить: ' + e.message; });
