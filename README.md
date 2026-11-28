# Запуск
1. Локально: `python3 -m http.server` в этой папке, открыть http://localhost:8000 (двойной клик по index.html не сработает).
2. GitHub: новый публичный репозиторий, загрузить содержимое папки, Settings → Pages → Deploy from a branch → main / root.
3. @BotFather: /newbot, затем в настройках бота включить кнопку меню (Menu Button) и указать адрес Pages.

# Материалы
- Фоны: assets/bg/имя.jpg, вертикальные 1080×1920, желательно до 300 КБ.
- Спрайты: assets/char/имя_эмоция.png, прозрачный фон, один размер и положение у всех эмоций; около 600×1200.
- Музыка: assets/music/имя.mp3, 96–128 kbps.
- Регистр в именах важен.

Сценарий: story.ink (тот же синтаксис, что в Inky).

# Теги
- `# bg: office` фон (сбрасывает слои и камеру)
- `# cam: left|center|right|0..100` плавный сдвиг камеры; виден, только если фон шире экрана (например, 1440×1920)
- `# layer: lamp on` / `# layer: lamp off` слой assets/layer/lamp.png, того же размера, что и фон, прозрачный
- `# char: anya happy left|center|right|0..100` без позиции персонаж остаётся на месте (новый встаёт в центр)
- `# hide: anya` / `# hide: all`
- `# fx: blur`, `# fx: dark`, `# fx: blur dark`, `# fx: none` эффект действует, пока не отменён
- `# music: theme` / `# music: stop` зацикленная музыка, assets/music/
- `# sfx: door` разовый звук, assets/sfx/door.mp3
- `# toast: Улика найдена` уведомление сверху на 3 секунды; в тексте нельзя использовать `#`
