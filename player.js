'use strict';

/*
 * FOUL DOSSIER — упрощённый клиент.
 * Сохраняет исходную схему Ink и исходные имена тегов.
 */

const SAVE = 'novel-save-v2';
const $ = id => document.getElementById(id);

const music = new Audio();
music.loop = true;

let story = null;
let source = '';
let scene = null;
let muted = false;

const sounds = new Set();

const emptyScene = () => ({
  bg: '',
  cam: 50,
  layers: [],
  chars: {},
  fx: [],
  music: '',
  name: '',
  text: ''
});

const POS = { left: 25, center: 50, right: 75 };
const CAM = { left: 0, center: 50, right: 100 };

const num = (value, table, fallback) => {
  if (value === undefined) return fallback;
  if (Object.prototype.hasOwnProperty.call(table, value)) return table[value];
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/* Сохранения */
const store = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(SAVE) || 'null');
    } catch (error) {
      console.warn('Ошибка чтения сохранения:', error);
      return null;
    }
  },
  set(value) {
    try {
      localStorage.setItem(SAVE, JSON.stringify(value));
    } catch (error) {
      console.warn('Ошибка записи сохранения:', error);
    }
  },
  clear() {
    try {
      localStorage.removeItem(SAVE);
    } catch (error) {
      console.warn('Ошибка удаления сохранения:', error);
    }
  }
};

function showError(message) {
  const element = $('error');
  element.textContent = message;
  element.hidden = false;
}

function applyTag(tag) {
  const [keyRaw, ...rest] = String(tag).split(':');
  const key = keyRaw.trim();
  const args = rest.join(':').trim().split(/\s+/);
  const [a, b, c] = args;

  switch (key) {
    case 'bg':
      if (scene.bg !== a) {
        scene.bg = a || '';
        scene.layers = [];
        scene.cam = 50;
      }
      break;

    case 'cam':
      scene.cam = num(a, CAM, 50);
      break;

    case 'layer':
      if (!a) break;
      scene.layers = scene.layers.filter(item => item !== a);
      if (b !== 'off') scene.layers.push(a);
      break;

    case 'char':
      if (!a) break;
      scene.chars[a] = {
        mood: b || 'neutral',
        x: num(c, POS, scene.chars[a]?.x ?? 50)
      };
      break;

    case 'hide':
      if (a === 'all') scene.chars = {};
      else if (a) delete scene.chars[a];
      break;

    case 'fx':
      scene.fx = a === 'none' ? [] : args.filter(Boolean);
      break;

    case 'music':
      scene.music = a === 'stop' ? '' : (a || '');
      break;

    case 'toast':
      toast(rest.join(':').trim());
      break;

    case 'sfx':
      if (a) playSfx(a);
      break;
  }
}

function playSfx(name) {
  if (muted || !name) return;

  const audio = new Audio(`assets/sfx/${name}.mp3`);
  sounds.add(audio);

  const cleanup = () => sounds.delete(audio);
  audio.addEventListener('ended', cleanup, { once: true });
  audio.addEventListener('error', cleanup, { once: true });
  audio.play().catch(cleanup);
}

function toast(message) {
  if (!message) return;
  const element = document.createElement('div');
  element.textContent = message;
  $('toasts').append(element);
  setTimeout(() => element.remove(), 3000);
}

function reveal(element) {
  const show = () => {
    if (element.isConnected) element.classList.add('show');
  };

  if (typeof element.decode === 'function') {
    element.decode().then(show).catch(show);
  } else {
    requestAnimationFrame(show);
  }
}

function fadeOut(element) {
  element.classList.remove('show');
  element.dataset.gone = '1';
  setTimeout(() => element.remove(), 600);
}

const alive = container =>
  [...container.children].filter(element => !element.dataset.gone);

function image(src, key) {
  const element = new Image();
  element.src = src;
  element.alt = '';
  element.dataset.key = key;
  return element;
}

function syncImages(container, folder, names, extension) {
  for (const element of alive(container)) {
    if (!names.includes(element.dataset.key)) fadeOut(element);
  }

  for (const name of names) {
    if (alive(container).some(element => element.dataset.key === name)) continue;
    const element = image(`assets/${folder}/${name}.${extension}`, name);
    container.append(element);
    reveal(element);
  }
}

function syncChars() {
  const container = $('chars');

  for (const element of alive(container)) {
    if (!scene.chars[element.dataset.key]) fadeOut(element);
  }

  for (const [name, character] of Object.entries(scene.chars)) {
    let element = alive(container).find(item => item.dataset.key === name);

    if (!element) {
      element = document.createElement('div');
      element.className = 'char';
      element.dataset.key = name;
      container.append(element);
      reveal(element);
    }

    element.style.left = `${character.x}%`;

    if (element.dataset.mood === character.mood) continue;

    element.dataset.mood = character.mood;
    const oldImages = [...element.children];
    const nextImage = image(
      `assets/char/${name}_${character.mood}.png`,
      character.mood
    );

    element.append(nextImage);
    reveal(nextImage);
    setTimeout(() => oldImages.forEach(old => old.remove()), 350);
  }
}

function playMusic() {
  if (!scene?.music) {
    music.pause();
    return;
  }

  const url = `assets/music/${scene.music}.mp3`;
  if (music.getAttribute('src') !== url) music.src = url;

  music.muted = muted;
  music.play().catch(error => {
    console.info('Музыка не запущена браузером:', error);
  });
}

function makeButton(label, action) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.addEventListener('click', event => {
    event.stopPropagation();
    action();
  });
  return element;
}

function render() {
  if (!story || !scene) return;

  $('stage').style.setProperty('--cam', `${scene.cam}%`);

  syncImages($('bg'), 'bg', scene.bg ? [scene.bg] : [], 'jpg');
  syncImages($('layers'), 'layer', scene.layers, 'png');
  syncChars();

  $('world').classList.toggle('blur', scene.fx.includes('blur'));
  $('shade').classList.toggle('on', scene.fx.includes('dark'));

  $('name').textContent = scene.name;
  $('text').textContent = scene.text;

  const buttons = story.currentChoices.map(choice =>
    makeButton(choice.text, () => {
      story.ChooseChoiceIndex(choice.index);
      advance();
    })
  );

  $('choices').replaceChildren(...buttons);

  if (!story.canContinue && story.currentChoices.length === 0) {
    const restart = makeButton('Повторить операцию', () => startNew());
    restart.className = 'plain';
    $('choices').append(restart);
  }

  playMusic();
}

function advance() {
  if (!story || !scene) return;

  try {
    let line = '';

    while (!line && story.canContinue) {
      line = story.Continue().trim();

      // InkJS возвращает теги именно для последнего Continue().
      const tags = story.currentTags || [];
      tags.forEach(applyTag);
    }

    if (line) {
      const match = line.match(/^([^:]{1,24}):\s+(.*)$/);
      scene.name = match ? match[1] : '';
      scene.text = match ? match[2] : line;
    }

    render();

    store.set({
      state: story.state.ToJson(),
      scene
    });

    // Диагностическая запись: помогает понять, что Ink реально выдал.
    console.info('[Foul Dossier] advance', {
      line,
      canContinue: story.canContinue,
      choices: story.currentChoices.length,
      sceneText: scene.text,
      music: scene.music
    });
  } catch (error) {
    console.error('[Foul Dossier] Ошибка выполнения Ink:', error);
    showError(`Ошибка выполнения сценария: ${error.message}`);
  }
}

function startNew() {
  try {
    if (!window.inkjs?.Compiler) {
      throw new Error('Не найден inkjs.Compiler. Проверьте подключение ink-full.js.');
    }

    story = new inkjs.Compiler(source).Compile();
    scene = emptyScene();

    ['bg', 'layers', 'chars', 'toasts', 'choices'].forEach(id => {
      $(id).replaceChildren();
    });

    store.clear();

    // Состояние игры переключается явно, а не только через HTML hidden.
    $('stage').classList.add('is-playing');
    $('menu').hidden = true;

    advance();
  } catch (error) {
    console.error('[Foul Dossier] Не удалось начать игру:', error);
    $('stage').classList.remove('is-playing');
    $('menu').hidden = false;
    showError(`Не удалось начать операцию: ${error.message}`);
  }
}

function continueGame(save) {
  try {
    if (!window.inkjs?.Compiler) {
      throw new Error('Не найден inkjs.Compiler. Проверьте подключение ink-full.js.');
    }

    story = new inkjs.Compiler(source).Compile();
    story.state.LoadJson(save.state);

    scene = {
      ...emptyScene(),
      ...(save.scene || {}),
      layers: Array.isArray(save.scene?.layers) ? save.scene.layers : [],
      chars: save.scene?.chars || {},
      fx: Array.isArray(save.scene?.fx) ? save.scene.fx : []
    };

    $('stage').classList.add('is-playing');
    $('menu').hidden = true;
    render();
  } catch (error) {
    console.warn('Не удалось восстановить сохранение. Начинаем заново.', error);
    store.clear();
    startNew();
  }
}

/* Нажатие по свободной области панели продолжает текст.
   Кнопки выбора не вызывают этот обработчик повторно. */
$('box').addEventListener('click', () => {
  if (story?.canContinue) advance();
});

$('mute').addEventListener('click', () => {
  muted = !muted;
  music.muted = muted;
  sounds.forEach(sound => {
    sound.muted = muted;
  });

  $('mute').textContent = muted ? 'Звук: выкл' : 'Звук: вкл';
  $('mute').setAttribute('aria-pressed', String(muted));
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) music.pause();
  else if (scene) playMusic();
});

$('continue').hidden = true;
$('new').hidden = true;
$('error').hidden = true;

if (window.Telegram?.WebApp) {
  window.Telegram.WebApp.ready();
  window.Telegram.WebApp.expand();
}

fetch('story.ink', { cache: 'no-cache' })
  .then(response => {
    if (!response.ok) throw new Error(`story.ink: HTTP ${response.status}`);
    return response.text();
  })
  .then(inkSource => {
    source = inkSource;

    if (!window.inkjs?.Compiler) {
      throw new Error('Библиотека inkjs не загрузилась. Проверьте файл ink-full.js.');
    }

    // Компилируем один раз при загрузке, чтобы ошибка появилась до запуска.
    new inkjs.Compiler(source).Compile();

    const save = (() => {
      try {
        return JSON.parse(localStorage.getItem(SAVE) || 'null');
      } catch {
        return null;
      }
    })();

    $('new').hidden = false;
    $('continue').hidden = !save;
    $('new').textContent = save ? 'Начать операцию заново' : 'Начать операцию';

    $('new').addEventListener('click', startNew);
    $('continue').addEventListener('click', () => continueGame(save));
  })
  .catch(error => {
    console.error('[Foul Dossier] Ошибка загрузки:', error);
    showError(`Не удалось загрузить игру: ${error.message}`);
  });
