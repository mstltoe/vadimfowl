#!/usr/bin/env python3
"""Проверка сценария: python3 check.py  (запускать из корня репозитория).
Ничего не меняет, только читает story.ink и папки assets/ ui/."""
import re, sys, os, difflib
from pathlib import Path

root = Path(__file__).resolve().parent
ink = (root / 'story.ink').read_text(encoding='utf-8')
code = re.sub(r'/\*[\s\S]*?\*/', '', ink)
code = re.sub(r'(?m)//.*$', '', code)               # комментарии (теги вида # bg: ... от них не страдают)

FORMATS = {'bg': ['webp', 'jpg', 'png'], 'layer': ['webp', 'png'], 'char': ['webp', 'png'],
           'zvonok': ['webp', 'png'], 'item': ['webp', 'png'], 'music': ['mp3'], 'sfx': ['mp3']}
errors, warns = [], []
used = set()                                         # реальные пути, которые сценарий использует


def folder_files(folder):
    d = root / 'assets' / folder
    return {p.name: p for p in d.iterdir()} if d.is_dir() else {}


def find(folder, name, line):
    """Ищет файл так же, как плеер: по порядку форматов; у char/zvonok ещё и name в нижнем регистре."""
    files = folder_files(folder)
    explicit = re.search(r'\.\w+$', name)
    names = [name] if explicit else [f'{name}.{e}' for e in FORMATS[folder]]
    if folder in ('char', 'zvonok') and not explicit:
        names += [f'{name.lower()}.{e}' for e in FORMATS[folder]]
    for n in names:
        if n in files:
            used.add(files[n]); return
    base = name.rsplit('.', 1)[0] if explicit else name
    ci = [f for f in files if f.rsplit('.', 1)[0].lower() == base.lower()]
    stems = [f.rsplit('.', 1)[0] for f in files]
    close = difflib.get_close_matches(base, stems, n=2, cutoff=.75)
    hint = (f' Есть файл с другим регистром: {ci[0]}.' if ci else
            f' Похожие: {", ".join(close)}.' if close else '')
    errors.append(f'строка {line}: нет файла assets/{folder}/{name} ({"/".join(FORMATS[folder])}).{hint}')


skipped = 0
for no, line in enumerate(code.split('\n'), 1):
    for key, value in re.findall(r'#\s*(bg|layer|char|item|music|sfx)\s*:([^#\n{}|\[\]]*)', line):
        if '{' in line.split('#', 1)[-1]:
            skipped += 1
        p = value.split(';')[0].split() if key == 'item' else value.split()
        if not p:
            continue
        a = p[0]
        if key == 'char':
            if len(p) < 2:
                errors.append(f'строка {no}: у # char не указана эмоция: «{value.strip()}»'); continue
            folder = 'zvonok' if a.startswith('zvonok') else 'char'
            find(folder, f'{a}_{p[1]}', no)
        elif key in ('music',) and a == 'stop':
            continue
        else:
            find(key, a, no)
    if re.search(r'#\s*(bg|layer|char|item|music|sfx)\s*:[^#\n]*\{', line):
        warns.append(f'строка {no}: тег с переменной, файл не проверен: {line.strip()[:70]}')

# обязательные файлы интерфейса
if not any((root / f).exists() for f in ('ui/crest.svg', 'ui/crest.webp')):
    warns.append('нет герба ui/crest.svg (или crest.webp): меню будет без него')

# не вызванные файлы
for folder in ('bg', 'layer', 'char', 'zvonok', 'item', 'music', 'sfx'):
    for name, path in folder_files(folder).items():
        if path.is_file() and path not in used and not name.endswith('.ink'):
            warns.append(f'не используется: assets/{folder}/{name} ({path.stat().st_size // 1024} КБ)')
stray = [p for p in (root / 'assets').rglob('*') if p.is_file() and p.suffix not in ('.webp', '.png', '.jpg', '.jpeg', '.mp3')]
for p in stray:
    errors.append(f'лишний файл в assets: {p.relative_to(root)}')

# оба формата сразу: старый файл перекрывается
for folder in ('bg', 'layer', 'char', 'zvonok', 'item'):
    stems = {}
    for f in folder_files(folder):
        stems.setdefault(f.rsplit('.', 1)[0], []).append(f)
    for s, fs in stems.items():
        if len(fs) > 1:
            warns.append(f'assets/{folder}/{s}: лежат сразу {", ".join(fs)}; плеер возьмёт первый по порядку webp, jpg, png')

# узлы и переходы
knots = set(re.findall(r'(?m)^\s*={2,}\s*(?:function\s+)?(\w+)', code))
labels = set(re.findall(r'(?m)^\s*[-*+]*\s*\((\w+)\)', code))
for no, line in enumerate(code.split('\n'), 1):
    for tgt in re.findall(r'->\s*(\w+(?:\.\w+)?)', line):
        base = tgt.split('.')[0]
        if base in ('END', 'DONE'):
            continue
        if base not in knots and base not in labels:
            errors.append(f'строка {no}: переход -> {tgt}, но такого узла нет')
called = set(re.findall(r'->\s*(\w+)', code))
for k in sorted(knots - called):
    warns.append(f'узел «{k}» нигде не вызывается (если это не стартовый, он недостижим)')

# переменные
declared = set(re.findall(r'(?m)^\s*VAR\s+(\w+)', code))
for v in sorted(declared):
    if len(re.findall(rf'\b{v}\b', code)) < 2:
        warns.append(f'переменная {v} объявлена, но нигде не используется')

print(f'Проверено строк сценария: {len(code.splitlines())}, узлов: {len(knots)}')
if errors:
    print(f'\nОШИБКИ ({len(errors)}):'); [print(' ✗', e) for e in errors]
if warns:
    print(f'\nПРЕДУПРЕЖДЕНИЯ ({len(warns)}):'); [print(' •', w) for w in warns]
if not errors:
    print('\nОшибок нет.')
sys.exit(1 if errors else 0)
