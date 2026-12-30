'use strict';
/* =========================================================================
 * Crimson Fury — тест ростера, плиточного выбора, секретного кода и простого
 * добивания L2+R2. Бойцы: ЮМИ, КЕНДЗИ, КОЛЯН, БОСТОН, ОТЕЦ ПИГИДИЙ,
 * МОНАХ ЛОБСАНГ.
 * ========================================================================= */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const GAME = path.resolve(__dirname, '..');

function makeCtx() {
  const t = {};
  return new Proxy(t, {
    get: function (o, p) {
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return function () { return { addColorStop: function () {} }; };
      if (p === 'measureText') return function () { return { width: 10 }; };
      if (p in o) return o[p];
      return function () {};
    },
    set: function (o, p, v) { o[p] = v; return true; }
  });
}
const ctxStub = makeCtx();
const canvasStub = { width: 960, height: 540, getContext: function () { return ctxStub; } };
const elements = {
  gameCanvas: canvasStub,
  gameContainer: { focus: function () {}, addEventListener: function () {}, click: function () {} }
};
const winHandlers = {};
const winStub = {
  addEventListener: function (ev, cb) { (winHandlers[ev] = winHandlers[ev] || []).push(cb); },
  AudioContext: undefined,
  webkitAudioContext: undefined
};
let fakePads = [];
const rafQueue = [];
const sandbox = {
  window: winStub,
  document: { getElementById: function (id) { return elements[id] || null; } },
  navigator: { getGamepads: function () { return fakePads; } },
  requestAnimationFrame: function (cb) { rafQueue.push(cb); return rafQueue.length; },
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  console: console
};
const context = vm.createContext(sandbox);
vm.runInContext(`
  (function () {
    let s = 20261227;
    Math.random = function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();
`, context);

const files = ['js/core.js', 'js/fighter.js', 'assets/fighters/physics.js', 'js/characters.js', 'js/effects.js', 'js/bloodfx.js',
  'assets/fighters/offline.js', 'assets/fighters/priest/last-bell.js', 'js/sprites.js', 'js/stages.js', 'js/renderer.js',
  'js/ai.js', 'js/game.js'];
for (const f of files) {
  vm.runInContext(fs.readFileSync(path.join(GAME, f), 'utf8'), context, { filename: f });
}
const catalogSrc = fs.readFileSync(path.join(GAME, 'scenes/catalog.js'), 'utf8');
vm.runInContext(catalogSrc + '\nMK.sceneCatalog = scenes;', context);
vm.runInContext('globalThis.__MK = MK;', context);
const MK = sandbox.__MK;

let frameErrors = 0;
function pump(n) {
  for (let i = 0; i < n; i++) {
    const cbs = rafQueue.splice(0, rafQueue.length);
    for (const cb of cbs) {
      try { cb(Date.now()); } catch (e) { frameErrors++; console.log('FRAME ERROR: ' + e.stack); }
    }
  }
}
function fire(type, code) {
  const ev = { code: code, repeat: false, preventDefault: function () {} };
  (winHandlers[type] || []).forEach(function (cb) { cb(ev); });
}
function tap(code, holdFrames) {
  fire('keydown', code);
  pump(holdFrames || 2);
  fire('keyup', code);
  pump(1);
}
function hold(code) { fire('keydown', code); }
function release(code) { fire('keyup', code); }
function makePad(pressedBtns, axes) {
  const buttons = [];
  for (let i = 0; i < 17; i++) {
    buttons.push({ pressed: !!(pressedBtns && pressedBtns[i]), value: (pressedBtns && pressedBtns[i]) ? 1 : 0 });
  }
  return { connected: true, id: 'Fake DualSense', index: 0, axes: axes || [0, 0, 0, 0], buttons: buttons };
}
function padTap(buttons, axes) {
  fakePads = [makePad(buttons, axes)];
  pump(2);
  fakePads = [makePad(null)];
  pump(2);
}

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.log('FAIL: ' + msg); }
  else { console.log('  ok: ' + msg); }
}
function state() { return MK.Game.getState(); }
function fighters() { return MK.Game.getFighters(); }
function awaitState(pred, maxFrames) {
  let n = 0;
  while (!pred() && n < (maxFrames || 80)) { pump(1); n++; }
  return n;
}
const P1_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyK', 'KeyI', 'KeyL', 'KeyO',
  'KeyP', 'KeyU', 'KeyJ', 'Semicolon', 'KeyR', 'Space', 'Enter', 'KeyV'];
function clearKeys() {
  for (const code of P1_KEYS) release(code);
  pump(2);
}

/* Запуск ---------------------------------------------------------------- */
console.log('== 1. Ростер и исходное состояние секретного режима ==');
(winHandlers['DOMContentLoaded'] || []).forEach(function (cb) { cb(); });
pump(1);
assert(state() === 'menu', 'игра стартовала в главном меню');
assert(MK.CHARACTERS.length === 8, 'в ростере восемь бойцов (' + MK.CHARACTERS.length + ')');
const ids = MK.CHARACTERS.map(function (c) { return c.id; }).join(',');
assert(ids === 'yumi,kenji,gopnik,robot,priest,monk,tlauikol,sigrun', 'порядок ростера: ' + ids);
assert(MK.CHARACTERS[2].name === 'КОЛЯН', 'гопника зовут Колян');
assert(MK.CHARACTERS[3].name === 'БОСТОН', 'робота зовут Бостон');
assert(MK.CHARACTERS[4].id === 'priest' && MK.CHARACTERS[4].name === 'ОТЕЦ ПИГИДИЙ',
  'пятый боец — отец Пигидий');
assert(MK.CHARACTERS[5].id === 'monk' && MK.CHARACTERS[5].name === 'МОНАХ ЛОБСАНГ',
  'шестой боец — монах Лобсанг');
assert(MK.CHARACTERS[2].title && MK.CHARACTERS[3].title && MK.CHARACTERS[4].title && MK.CHARACTERS[5].title,
  'у новых бойцов есть титулы');
assert(MK.localSprites.bindings.gopnik === 'gopnik' && MK.localSprites.bindings.robot === 'robot',
  'спрайт-паки gopnik/robot привязаны');
assert(MK.localSprites.bindings.priest === 'priest' && MK.localSprites.bindings.monk === 'monk',
  'спрайт-паки priest/monk привязаны');
assert(!!MK.localSprites.characters.gopnik && !!MK.localSprites.characters.robot &&
  !!MK.localSprites.characters.priest && !!MK.localSprites.characters.monk,
  'все четыре новых пака загружены');
assert(MK.Game.getUI().simpleFinisher === false, 'простое добивание по умолчанию выключено');
assert(MK.Game.getUI().charCount === 8, 'UI сообщает о восьми бойцах');

/* ============================ 2. Секретный код ============================ */
console.log('== 2. Секретный код в главном меню ==');
/* ↑ ↑ ↓ ↓ ← → ◯ на DualSense: D-pad 12,12,13,13,14,15 и ◯(1). */
for (const b of [12, 12, 13, 13, 14, 15, 1]) padTap({ [b]: true });
assert(state() === 'secret', 'код открывает секретные настройки');
assert(MK.Game.getUI().simpleFinisher === true, 'после кода простое добивание включено');

/* Переключатель в секретном меню. */
padTap({ 0: true });
assert(MK.Game.getUI().simpleFinisher === false, '✕ в секретном меню выключает режим');
padTap({ 0: true });
assert(MK.Game.getUI().simpleFinisher === true, '✕ снова включает режим');
padTap({ 1: true });
assert(state() === 'menu', '◯ возвращает из секретных настроек в меню');

/* Тот же код с клавиатуры: W W S S A D L. */
for (const code of ['KeyW', 'KeyW', 'KeyS', 'KeyS', 'KeyA', 'KeyD', 'KeyL']) tap(code);
assert(state() === 'secret', 'клавиатурный код тоже открывает секретные настройки');
tap('Backspace');
assert(state() === 'menu', 'Backspace возвращает из секретных настроек');
assert(MK.Game.getUI().simpleFinisher === true, 'режим остаётся включённым в рамках сессии');

/* ============================ 3. Плиточный выбор ============================ */
console.log('== 3. Плиточный выбор бойцов ==');
padTap({ 13: true }); // AI -> 2 ИГРОКА
padTap({ 0: true });
assert(state() === 'select', 'меню открывает выбор бойцов');
assert(MK.Game.getUI().charCount === 8, 'на экране выбора восемь плиток');
assert(MK.Game.getUI().menuCursor === 0, 'курсор P1 стартует на первой плитке');
padTap({ 15: true }); // вправо: 0 -> 1
assert(MK.Game.getUI().menuCursor === 1, 'вправо перемещает курсор на соседнюю плитку');
padTap({ 13: true }); // вниз: 1 -> 4 (ОТЕЦ ПИГИДИЙ)
assert(MK.Game.getUI().menuCursor === 4, 'вниз по сетке ведёт на отца Пегидия');
padTap({ 15: true }); // вправо: 4 -> 5 (МОНАХ ЛОБСАНГ)
assert(MK.Game.getUI().menuCursor === 5, 'вправо ведёт на монаха Лобсанга');
padTap({ 14: true }); // влево: 5 -> 4
assert(MK.Game.getUI().menuCursor === 4, 'влево возвращает к отцу Пегидию');
padTap({ 14: true }); // влево: 4 -> 3 (БОСТОН)
assert(MK.Game.getUI().menuCursor === 3, 'влево по нижнему ряду — Бостон');
padTap({ 12: true }); // вверх: 3 -> 0
assert(MK.Game.getUI().menuCursor === 0, 'вверх по сетке');
padTap({ 13: true }); // вниз: 0 -> 3 (БОСТОН)
assert(MK.Game.getUI().menuCursor === 3, 'вниз ведёт к Бостону');
padTap({ 13: true }); // вниз: 3 -> 6 (ТЛАУИКОЛЬ)
assert(MK.Game.getUI().menuCursor === 6, 'третий ряд открывает Тлауиколя');
padTap({ 15: true });
assert(MK.Game.getUI().menuCursor === 7, 'справа от Тлауиколя стоит Сигрюн');
padTap({ 15: true });
assert(MK.Game.getUI().menuCursor === 6, 'в последнем ряду курсор не выходит за пределы плиток');
padTap({ 12: true }); // вверх: 6 -> 3
padTap({ 12: true }); // вверх: 3 -> 0
padTap({ 15: true }); // вправо: 0 -> 1
padTap({ 15: true }); // вправо: 1 -> 2 (КОЛЯН)
assert(MK.Game.getUI().menuCursor === 2, 'курсор на Коляне');
padTap({ 0: true });
assert(MK.Game.getUI().selectedP1 === 2 && MK.Game.getUI().menuPhase === 'p2',
  'P1 выбрал Коляна, ход перешёл к P2');
assert(MK.Game.getUI().menuCursor === 3, 'P2 по умолчанию на следующей плитке — Бостон');
padTap({ 0: true });
assert(state() === 'fight', 'выбор бойцов запускает бой');
assert(MK.Game.getUI().selectedP2 === 3, 'P2 выбрал Бостона');

/* ============================ 4. Бой новыми бойцами ============================ */
console.log('== 4. Колян против Бостона ==');
pump(95);
let f = fighters();
assert(f.p1.char.id === 'gopnik' && f.p2.char.id === 'robot', 'в бою именно новые бойцы');
assert(f.p1.char.name === 'КОЛЯН' && f.p2.char.name === 'БОСТОН', 'имена в бою совпадают');
for (const side of [f.p1, f.p2]) {
  assert(!!side.char.attacks.weaponPoint, side.char.name + ': есть оружие');
  assert(!!side.char.attacks.slide, side.char.name + ': есть подкат');
  assert(Object.keys(side.char.supS).length === 3, side.char.name + ': три супера');
}
clearKeys();
f.p1.reset(300); f.p2.reset(355);
pump(2);
/* Бостон должен уметь начать свой фирменный залп. */
f.p2.startAttack(f.p2.char.attacks.weaponPoint);
pump(2);
assert(f.p2.state === 'attack', 'Бостон начинает оружейный залп');
f.p1.reset(300); f.p2.reset(355);
pump(2);

/* Колян добивает Бостона прямым в корпус. */
f.p2.health = 4;             // удар в корпус: 6 урона × 0.7 масштаба = 4
f.p1.x = 300; f.p2.x = 355; f.p1.y = MK.GROUND; f.p2.y = MK.GROUND;
f.p1.meter = 0;
pump(2);
padTap({ 0: true }); // ✕ = удар в корпус
let guard = awaitState(function () { return state() === 'finish'; }, 40);
assert(state() === 'finish', 'удар Коляна переводит бой в Finish Him (' + guard + ')');
let ui = MK.Game.getUI().finish;
assert(ui && ui.allow === true, 'Бостона можно добить');
assert(ui.pose === 'kneel', 'после удара в корпус Бостон на коленях (' + ui.pose + ')');

/* Простое добивание: L2+R2. */
assert(MK.Game.getUI().simpleFinisher === true, 'секретный режим всё ещё активен');
padTap({ 6: true, 7: true }); // L2 + R2
guard = awaitState(function () {
  const u = MK.Game.getUI().finish;
  return !!(u && u.phase === 'fatality');
}, 40);
assert(guard < 40, 'L2+R2 запускает фаталити без комбинации');
guard = awaitState(function () {
  const u = MK.Game.getUI().finish;
  return !!(u && u.cutDone);
}, 70);
assert(guard < 70, 'во время фаталити Коляна голова Бостона отделяется');
assert(MK.Effects.heads.length === 1,
       'отрубленная пулей голова осталась лежать (не лопнула в ошметки)');

/* Ждём следующий раунд. */
guard = awaitState(function () { return state() !== 'finish'; }, 200);
assert(state() === 'roundEnd' || state() === 'gameOver', 'после фаталити раунд завершён');
awaitState(function () { return state() === 'fight'; }, 300);
pump(95);
f = fighters();
assert(f.p1.char.id === 'gopnik' && f.p2.char.id === 'robot', 'следующий раунд — те же бойцы');

/* Второе добивание — уже обычной комбинацией Коляна: → → ◯. */
f.p1.reset(300); f.p2.reset(355);
pump(2);
f.p2.health = 4;             // удар в корпус: 6 урона × 0.7 масштаба = 4
padTap({ 0: true }); // добиваем ударом в корпус
awaitState(function () { return state() === 'finish'; }, 40);
ui = MK.Game.getUI().finish;
assert(state() === 'finish' && ui && ui.allow, 'второй нокаут снова открывает Finish Him');
padTap({ 15: true }); // вперёд
padTap({ 15: true }); // вперёд
padTap({ 1: true });  // ◯
guard = awaitState(function () {
  const u = MK.Game.getUI().finish;
  return !!(u && u.phase === 'fatality');
}, 60);
assert(guard < 60, 'комбинация Коляна → → + ◯ тоже запускает фаталити');
guard = awaitState(function () {
  const u = MK.Game.getUI().finish;
  return !!(u && u.cutDone);
}, 70);
assert(guard < 70, 'второе фаталити также отрубает голову');
guard = awaitState(function () { return state() !== 'finish'; }, 200);
assert(guard < 200, 'после второго фаталити раунд завершается');
awaitState(function () { return state() === 'gameOver'; }, 300);
assert(state() === 'gameOver', 'два раунда подряд дают победу в матче');

console.log('== 5. Исключения ==');
assert(frameErrors === 0, 'ни одного исключения за прогон (' + frameErrors + ')');
console.log('');
if (failures === 0) {
  console.log('РОСТЕР, ПЛИТКИ И СЕКРЕТНЫЙ РЕЖИМ: ВСЕ ПРОВЕРКИ ПРОШЛИ');
} else {
  console.log('ПРОВАЛЕНО: ' + failures);
  process.exitCode = 1;
}
