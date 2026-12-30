# Контракт паков спрайтов Crimson Fury

Контракт обязателен для **всех** паков в `assets/fighters/`, а не только для
привязанных к игре. Машиночитаемая версия — `contract.json`; она является
источником истины для проверки. Этот файл объясняет те же правила человеку.

## Структура пака

```text
assets/fighters/<pack-id>/
  character.json          # обязательно
  portrait.webp           # обязательно
  reference.webp          # необязательно (можно ссылаться на кадр)
  frames/
    stance/               # базовые группы — одинаковые у всех
    movement/
    defense/
    punch/
    kick/
    reaction/
    throw/
    down/
    finisher/
    victory/
    weapon/
    air/
    <unique>/             # только если группа объявлена в extraGroups
  …                       # дополнительные файлы пака разрешены
```

`<pack-id>` — имя папки. Оно же должно совпадать с `id` в `character.json`.

## Базовые группы

Эти двенадцать папок обязательны у каждого готового пака и должны содержать
хотя бы один кадр из `character.json.images`.

| Группа | Что сюда класть |
|---|---|
| `stance` | Стойки, готовность, ожидание (`idle`, `ready`, …) |
| `movement` | Ходьба, бег, шаг назад, прыжок, приземление, `launch`/`rise` |
| `defense` | `block`, `low_block` |
| `punch` | Удары руками, корпусом, лицом, замахи для рук |
| `kick` | Удары ногами, `chamber`, типы киков |
| `reaction` | `hit_face`, `hit_torso`, `hurt_leg`, `dizzy` |
| `throw` | Захват, бросок, позы жертвы (`inverted`) |
| `down` | Падения, лежание, подъём (`kneel`, `sit`, `down_flat`, `kneel_up`) |
| `finisher` | Финальные позы и кадры добивания/фаталити |
| `victory` | Победные позы |
| `weapon` | Оружие и его спецэффекты |
| `air` | Воздушные атаки (`air_straight`, `air_hammer`, …) |

Вложенные подпапки внутри базовой группы разрешены: группа определяется
первым сегментом после `frames/`. Например, `frames/movement/back/back_1.png`
относится к базовой группе `movement`.

## Уникальные группы

Персонаж может иметь свои папки, но они должны быть явно перечислены в
`contract.json.extraGroups` для его `<pack-id>`.

Сейчас разрешены:

- `ninja`, `samurai`: `inbetween`;
- `gopnik`, `robot`, `priest`: `spin`, `sweep`.

Если нужна новая уникальная группа — добавьте её в `extraGroups` и в этот
файл. Без записи в `extraGroups` проверка считает группу ошибкой.

## `character.json`

Обязательные поля и ограничения:

- `version` — `1` (см. `contract.json.packVersion`);
- `id` — совпадает с именем папки;
- `facing` — `"right"`;
- `anchor` — `[192, 312]` (точка опоры на холсте);
- `height` — положительное число;
- `portrait` — `"portrait.webp"`;
- `portraitFacing` — `"left"` или `"right"`;
- `reference` — необязательное поле; если есть, путь должен существовать.
  Это может быть корневой концепт-лист (`reference.webp`) или кадр пака.
  У `gopnik` и `robot` сейчас указан `frames/stance/idle.png`;
- `images` — объект `имя кадра -> путь`;
- `attacks` и `supers` — значения должны быть именами существующих серий;
- `animations` — объект серий.

Требования к `images`:

- путь вида `frames/<группа>/...<имя>.png`;
- группа — базовая или разрешённая уникальная для этого пака;
- файл существует и не пуст;
- PNG размером **384 × 320**.

Необязательный объект `imageLayout` задаёт поправки для отдельных рисунков.
Ключи совпадают с ключами `images`. Поле `scale` меняет размер рисунка вокруг
его опорной точки. Поле `anchor` задаёт координаты этой точки на PNG.
Опорная точка из кадра клипа имеет приоритет. Поправки применяются и
при обычной отрисовке, и в парных сценах.

Требования к `animations`:

- есть все серии из `contract.json.requiredAnimations` (47 базовых серий);
- каждый кадр ссылается на существующий ключ `images`;
- `ticks` — целое число больше нуля;
- у парных кадров `partner.image` тоже существует в `images`.

Если у серии `finisher` стоит `paired: true`, это парная сцена
«победитель + жертва»: игра рисует обе позы по `partner`-кадрам, а при
наличии поля `bell` вызывает `assets/fighters/priest/last-bell.js`. В этом
случае `finish` не используется как анимация победителя. У отца Пегидия и
монаха Лобсанга `finisher` именно парный; у остальных — обычное фаталити.

## Черновики и непривязанные паки

`contract.json` явно хранит два списка:

- `drafts` — папки бойцов на стадии черновика (сейчас список пуст);
- `unbound` — готовые паки, ещё не привязанные в `bindings.json` (сейчас список пуст).

Готовый пак с `character.json` обязан быть либо в `bindings.json`, либо в
`unbound`, либо в `drafts`. Это не даёт паку потеряться между игрой и
контрактом.

## Проверка

```bash
node tools/check-sprites.cjs   # контракт всех паков
node tools/check-physics.cjs   # физический контракт персонажей
node tools/build-sprites.cjs   # спрайты + offline.js + пересборка physics.js
node tools/build-physics.cjs   # пересборка physics.js из physics-contract.json
node tests/contract-test.js    # оба контракта в составе тестов
node tests/combat-contract-test.js # стрельба, ярусы, фаталити, робот
node tests/sprites-test.js     # игровая целостность спрайтов
```

`check-sprites` проверяет все шесть паков. `build-sprites` проверяет спрайты,
пересобирает `offline.js`, затем пересобирает и проверяет `physics.js`.
Файлы внутри `frames/`, которые не перечислены в `images`, выводятся
предупреждением: их нужно либо добавить в `images`, либо удалить.

Физический контракт (масса, рост, дальность атак, бег, стамина, прыжок,
снаряды и дальние фаталити) описан в `physics-contract.json` и `PHYSICS.md`.
`physics.js` — генерируемая копия; править её руками нельзя.

Автономный `priest/preview.html` хранит встроенную копию данных пака. Если
переносите его кадры или меняете пути, обновляйте эту копию вместе с
`character.json` (общий `animations.html` читает пересобранный `offline.js`).

## Добавить нового бойца

1. Возьмите за основу готовый пак (`ninja`/`samurai`) или соберите новый с
   теми же двенадцатью базовыми папками.
2. Замените графику и обновите `character.json`: `id`, `portrait`, `reference`,
   `images`, `animations`.
3. Если нужны уникальные папки — добавьте их в `contract.json.extraGroups` и
   в этот файл.
4. Для игрового бойца добавьте пару в `bindings.json`, профиль в
   `physics-contract.json` и описание персонажа в `js/characters.js`. Для ещё
   не готового к игре пака укажите его в `unbound`.
5. Запустите `node tools/check-sprites.cjs`, `node tools/check-physics.cjs`,
   `node tools/build-sprites.cjs`, `node tests/contract-test.js` и
   `node tests/combat-contract-test.js`.
