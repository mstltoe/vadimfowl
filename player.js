'use strict';

/* =========================================================
   FOUL DOSSIER — игровой клиент
   Сценарий хранится отдельно в story.ink.
   ========================================================= */

const SAVE = 'novel-save-v2'; // Увеличьте версию ключа, если меняется формат сохранения.
const $ = id => document.getElementById(id);

const music = new Audio();
music.loop = true;
music.preload = 'none';

let story = null;
let source = '';
let scene = null;
let muted = false;

const sounds = new Set();

const store = {
  get() {
    try {
      const raw = localStorage.getItem(SAVE);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      console.warn('Не удалось прочитать сохранение:', error);
      return null;
    }
  },
  set(value) {
    try {
      localStorage.setItem(SAVE, JSON.stringify(value));
    } catch (error) {
      console.warn('Не удалось записать сохранение:', error);
      showError('Не удалось сохранить прогресс. Возможно, хранилище браузера недоступно.');
    }
  },
  remove() {
    try {
      localStorage.removeItem(SAVE);
    } catch (error) {
      console.warn('Не удалось удалить сохранение:', error);
    }
  }
};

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
  const mapped = table[value];
  if (mapped !== undefined) return mapped;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

function showError(message) {
  const error = $('error');
  if (!error) return;
  error.textContent = message;
  error.hidden = false;
}

function clearError() {
  const error = $('error');
  if (!error) return;
  error.textContent = '';
  error.hidden = true;
}

function applyTag(tag) {
  const [rawKey, ...rest] = String(tag).split(':');
  const key = rawKey.trim();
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
      scene.layers = scene.layers.filter(name => name !== a);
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

  const sound = new Audio(`assets/sfx/${name}.mp3`);
  sound.preload = 'none';
  sounds.add(sound);

  const cleanup = () => sounds.delete(sound);
  sound.addEventListener('ended', cleanup, { once: true });
  sound.addEventListener('error', cleanup, { once: true });

  sound.play().catch(error => {
    cleanup();
    console.warn(`Не удалось воспроизвести звук "${name}":`, error);
  });
}

function toast(message) {
  const host = $('toasts');
  if (!host || !message) return;

  const element = document.createElement('div');
  element.textContent = message;
  host.append(element);

  window.setTimeout(() => element.remove(), 3100);
}

/* Плавное появление и удаление визуальных элементов. */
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
  window.setTimeout(() => element.remove(), 650);
}

const alive = container =>
  [...container.children].filter(element => !element.dataset.gone);

function image(src, key) {
  const element = new Image();
  element.src = src;
  element.alt = '';
  element.dataset.key = key;
  element.draggable = false;
  return element;
}

/* Синхронизирует фоновые изображения и дополнительные слои. */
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
      element.style.left = `${character.x}%`;
      container.append(element);
      reveal(element);
    }

    element.style.left = `${character.x}%`;

    if (element.dataset.mood === character.mood) continue;

    element.dataset.mood = character.mood;
    const previousImages = [...element.children];
    const nextImage = image(
      `assets/char/${name}_${character.mood}.png`,
      character.mood
    );

    element.append(nextImage);
    reveal(nextImage);

    window.setTimeout(() => {
      previousImages.forEach(oldImage => oldImage.remove());
    }, 400);
  }
}

function playMusic() {
  if (!scene || !scene.music) {
    music.pause();
    return;
  }

  const url = `assets/music/${scene.music}.mp3`;

  if (music.getAttribute('src') !== url) {
    music.src = url;
  }

  music.muted = muted;

  music.play().catch(error => {
    // Браузер может запрещать autoplay до первого действия пользователя.
    console.info('Воспроизведение музыки ожидает действия пользователя:', error);
  });
}

function updateMuteButton() {
  const button = $('mute');
  if (!button) return;

  button.textContent = muted ? 'Звук: выкл' : 'Звук: вкл';
  button.setAttribute('aria-pressed', String(muted));
  button.setAttribute(
    'aria-label',
    muted ? 'Включить звук' : 'Выключить звук'
  );
}

function render() {
  if (!scene || !story) return;

  $('stage').style.setProperty('--cam', `${scene.cam}%`);

  syncImages($('bg'), 'bg', scene.bg ? [scene.bg] : [], 'jpg');
  syncImages($('layers'), 'layer', scene.layers, 'png');
  syncChars();

  $('world').classList.toggle('blur', scene.fx.includes('blur'));
  $('shade').classList.toggle('on', scene.fx.includes('dark'));

  $('name').textContent = scene.name;
  $('text').textContent = scene.text;

  const choices = story.currentChoices.map(choice =>
    button(choice.text, () => {
      story.ChooseChoiceIndex(choice.index);
      advance();
    })
  );

  $('choices').replaceChildren(...choices);

  if (!story.canContinue && story.currentChoices.length === 0) {
    const restart = button('Повторить операцию', () => start(null));
    restart.className = 'plain';
    $('choices').append(restart);
  }

  playMusic();
}

function button(label, action) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.addEventListener('click', event => {
    event.stopPropagation();
    action();
  });
  return element;
}

function advance() {
  if (!story || !scene) return;

  try {
    let line = '';

    while (!line && story.canContinue) {
      line = story.Continue().trim();
      story.currentTags.forEach(applyTag);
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
  } catch (error) {
    console.error('Ошибка выполнения сценария:', error);
    showError(`Ошибка сценария: ${error.message}`);
  }
}

function normalizeScene(savedScene) {
  const fallback = emptyScene();
  if (!savedScene || typeof savedScene !== 'object') return fallback;

  return {
    ...fallback,
    ...savedScene,
    layers: Array.isArray(savedScene.layers) ? savedScene.layers : [],
    chars: savedScene.chars && typeof savedScene.chars === 'object'
      ? savedScene.chars
      : {},
    fx: Array.isArray(savedScene.fx) ? savedScene.fx : [],
    cam: Number.isFinite(Number(savedScene.cam)) ? Number(savedScene.cam) : 50
  };
}

function start(save) {
  clearError();

  try {
    story = new inkjs.Compiler(source).Compile();
    scene = emptyScene();

    for (const id of ['bg', 'layers', 'chars', 'toasts']) {
      $(id).replaceChildren();
    }

    $('menu').hidden = true;
    if (!save) store.remove();

    if (save) {
      try {
        story.state.LoadJson(save.state);
        scene = normalizeScene(save.scene);
        render();
        return;
      } catch (error) {
        console.warn('Сохранение несовместимо, начинаем заново:', error);
        store.remove();
        scene = emptyScene();
      }
    }

    advance();
  } catch (error) {
    console.error('Не удалось запустить новеллу:', error);
    $('menu').hidden = false;
    showError(`Не удалось запустить операцию: ${error.message}`);
  }
}

/* Клик по свободной области диалоговой панели продолжает сцену. */
$('box').addEventListener('click', () => {
  if (story?.canContinue) advance();
});

$('mute').addEventListener('click', () => {
  muted = !muted;
  music.muted = muted;
  sounds.forEach(sound => {
    sound.muted = muted;
  });
  updateMuteButton();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    music.pause();
  } else if (scene) {
    playMusic();
  }
});

/* Клавиатурное управление: Enter / пробел продолжают реплику. */
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  if (!story?.canContinue || $('menu').hidden === false) return;

  const target = event.target;
  if (target instanceof HTMLElement &&
      (target.closest('button, a, input, textarea, select') ||
       target.isContentEditable)) return;

  event.preventDefault();
  advance();
});

$('continue').hidden = true;
$('new').hidden = true;
updateMuteButton();

fetch('story.ink', { cache: 'no-cache' })
  .then(response => {
    if (!response.ok) throw new Error(`story.ink: HTTP ${response.status}`);
    return response.text();
  })
  .then(inkSource => {
    source = inkSource;

    // Проверяем сценарий до показа кнопок запуска.
    new inkjs.Compiler(source).Compile();

    const save = store.get();
    $('new').hidden = false;
    $('continue').hidden = !save;
    $('new').textContent = save
      ? 'Начать операцию заново'
      : 'Начать операцию';

    $('new').addEventListener('click', () => start(null));
    $('continue').addEventListener('click', () => start(save));
  })
  .catch(error => {
    console.error('Не удалось загрузить сценарий:', error);
    showError(`Не удалось загрузить сценарий: ${error.message}`);
  });

/* Telegram Web App подключён с defer, поэтому инициализируем после загрузки страницы. */
function initTelegramWebApp() {
  if (!window.Telegram?.WebApp) return;

  try {
    window.Telegram.WebApp.ready();
    window.Telegram.WebApp.expand();
  } catch (error) {
    console.warn('Не удалось инициализировать Telegram Web App:', error);
  }
}

if (document.readyState === 'complete') {
  initTelegramWebApp();
} else {
  window.addEventListener('load', initTelegramWebApp, { once: true });
}
