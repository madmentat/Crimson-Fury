'use strict';
/* =========================================================================
 * Crimson Fury — два геймпада:
 *   - первый подключённый управляет P1, второй — P2;
 *   - P2 выбирает бойца своим геймпадом (и может вернуться назад);
 *   - P2-геймпад не управляет выбором P1;
 *   - в бою каждый геймпад управляет только своим бойцом;
 *   - вибрация P2 идёт на второй геймпад;
 *   - Options второго геймпада открывает меню.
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
    let s = 20261230;
    Math.random = function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();
`, context);

const files = ['js/core.js', 'js/fighter.js', 'assets/fighters/physics.js', 'js/characters.js',
  'js/effects.js', 'js/bloodfx.js', 'assets/fighters/offline.js',
  'assets/fighters/priest/last-bell.js', 'js/sprites.js', 'js/stages.js',
  'js/renderer.js', 'js/ai.js', 'js/game.js', 'js/online.js'];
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
function makePad(pressedBtns, axes, index) {
  const buttons = [];
  for (let i = 0; i < 17; i++) {
    buttons.push({ pressed: !!(pressedBtns && pressedBtns[i]), value: (pressedBtns && pressedBtns[i]) ? 1 : 0 });
  }
  return {
    connected: true, id: 'Fake DualSense ' + index, index: index,
    axes: axes || [0, 0, 0, 0], buttons: buttons
  };
}
function setPads(p1Buttons, p2Buttons) {
  fakePads = [makePad(p1Buttons, null, 0), makePad(p2Buttons, null, 1)];
  pump(2);
}
function releasePads() { setPads(null, null); }
function tapP1(buttons) { setPads(buttons, null); releasePads(); }
function tapP2(buttons) { setPads(null, buttons); releasePads(); }
function tapBoth(p1Buttons, p2Buttons) { setPads(p1Buttons, p2Buttons); releasePads(); }
function holdP1(buttons, frames) { setPads(buttons, null); pump(frames || 1); releasePads(); }
function holdP2(buttons, frames) { setPads(null, buttons); pump(frames || 1); releasePads(); }
function state() { return MK.Game.getState(); }
function ui() { return MK.Game.getUI(); }
function fighters() { return MK.Game.getFighters(); }
function awaitState(pred, maxFrames) {
  let n = 0;
  while (!pred() && n < (maxFrames || 80)) { pump(1); n++; }
  return n;
}

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.log('FAIL: ' + msg); }
  else console.log('  ok: ' + msg);
}

console.log('== 1. Два геймпада в меню и одновременный выбор бойцов ==');
(winHandlers['DOMContentLoaded'] || []).forEach(function (cb) { cb(); });
pump(1);
assert(state() === 'menu', 'главное меню открыто');
assert(/^\d+\.\d+\.\d+$/.test(MK.VERSION), 'версия сборки задана (' + MK.VERSION + ')');
assert(typeof MK.Renderer.drawVersionTag === 'function', 'метка версии подключена');
/* В главном меню оба пада равноправны. При одновременном нажатии
   срабатывает один шаг (приоритет у первого пада). */
tapP1({ 13: true }); // P1: AI -> 2 ИГРОКА
assert(ui().menuCursor === 1, 'первый геймпад двигает главное меню');
tapP2({ 12: true }); // P2: 2 ИГРОКА -> AI
assert(ui().menuCursor === 0, 'второй геймпад тоже двигает главное меню');
tapBoth({ 13: true }, { 13: true }); // оба вниз одновременно — один шаг
assert(ui().menuCursor === 1, 'одновременное нажатие двух падов даёт один шаг меню');
tapP2({ 0: true }); // ✕ второго геймпада
assert(state() === 'select' && ui().dualSelect === true && ui().menuPhase === 'both',
  'второй геймпад запустил общий выбор 2P');
assert(ui().p1Cursor === 0 && ui().p2Cursor === 1 &&
  ui().p1Locked === false && ui().p2Locked === false,
  'оба квадрата выбора активны одновременно');

/* Каждый пад двигает только свой курсор. */
tapP2({ 15: true });
assert(ui().p1Cursor === 0 && ui().p2Cursor === 2, 'второй пад двигает только курсор P2');
tapP2({ 14: true });
assert(ui().p1Cursor === 0 && ui().p2Cursor === 1, 'второй пад возвращает свой курсор');
tapP1({ 13: true });
assert(ui().p1Cursor === 3 && ui().p2Cursor === 1, 'первый пад двигает только курсор P1');
tapBoth({ 15: true }, { 15: true });
assert(ui().p1Cursor === 4 && ui().p2Cursor === 2,
  'оба курсора двигаются одновременно и независимо (P1=4, P2=2)');

/* P2 фиксирует выбор и может отменить его сам. */
tapP2({ 0: true });
assert(ui().p2Locked === true && ui().selectedP2 === 2 && ui().p1Locked === false,
  'второй пад зафиксировал выбор P2');
tapP2({ 1: true }); // ◯ второго пада — снять свою блокировку
assert(ui().p2Locked === false && ui().selectedP2 === -1 && state() === 'select',
  'второй пад может снять свой выбор');

/* P1 фиксирует выбор; после этого его пад не должен управлять P2. */
tapP1({ 0: true });
assert(ui().p1Locked === true && ui().selectedP1 === 4, 'первый пад зафиксировал выбор P1');
const p2CursorLocked = ui().p2Cursor;
tapP1({ 15: true });
assert(ui().p1Cursor === 4 && ui().p2Cursor === p2CursorLocked,
  'после фиксации P1 первый пад не двигает квадрат P2');
tapP1({ 1: true }); // ◯ — снять блокировку P1
assert(ui().p1Locked === false && ui().selectedP1 === -1, 'первый пад может снять свой выбор');
tapP1({ 0: true }); // снова фиксируем P1
assert(ui().p1Locked === true && ui().selectedP1 === 4, 'P1 повторно зафиксирован');

/* Второй пад подтверждает свой выбор — бой стартует. */
tapP2({ 0: true });
assert(state() === 'fight', 'после подтверждения обоих падов начался бой');
const selectedP1 = ui().selectedP1;
const selectedP2 = ui().selectedP2;
assert(selectedP1 === 4 && selectedP2 === 2,
  'выбраны оба бойца (P1=' + selectedP1 + ', P2=' + selectedP2 + ')');

pump(95); // анонс раунда
let f = fighters();
const p1 = f.p1, p2 = f.p2;
assert(MK.Game.getMode().vsMode === '2p', 'бой идёт в режиме 2 игрока');
assert(p1.char.id === MK.CHARACTERS[selectedP1].id && p2.char.id === MK.CHARACTERS[selectedP2].id,
  'в бою именно выбранные бойцы');

console.log('== 2. Бой: каждый геймпад управляет своим бойцом ==');
p1.reset(250); p2.reset(750); pump(2);
assert(p1.state === 'idle' && p2.state === 'idle', 'оба бойца готовы');

holdP1({ 0: true }, 3); // ✕ первого геймпада
assert(p1.state === 'attack' && p2.state === 'idle', 'первый геймпад атакует только P1');
let guard = 0;
while (p1.state !== 'idle' && guard < 120) { pump(1); guard++; }

holdP2({ 0: true }, 3); // ✕ второго геймпада
assert(p2.state === 'attack' && p1.state === 'idle', 'второй геймпад атакует только P2');
guard = 0;
while (p2.state !== 'idle' && guard < 120) { pump(1); guard++; }

const p1x = p1.x, p2x = p2.x;
holdP2({ 14: true }, 6); // D-pad влево второго геймпада
assert(p2.x < p2x && p1.x === p1x, 'второй геймпад двигает только P2');
const p2After = p2.x;
holdP1({ 15: true }, 6); // D-pad вправо первого геймпада
assert(p1.x > p1x && p2.x === p2After, 'первый геймпад двигает только P1');

holdP2({ 1: true }, 3); // ◯ второго геймпада = удар ногой, не «назад» в бою
assert(state() === 'fight' && p2.state === 'attack', '◯ второго геймпада в бою — игровое действие, не выход в меню');
guard = 0;
while (p2.state !== 'idle' && guard < 120) { pump(1); guard++; }

console.log('== 3. Фаталити вторым геймпадом ==');
p1.reset(300); p2.reset(360);
p1.health = 0; p1.isDead = true; p1.state = 'knockdown'; p1.hitBy = null;
pump(5);
assert(state() === 'finish' && ui().finish && ui().finish.winnerIndex === 2,
  'нокдаун P1 открывает добивание P2');
tapP2({ 14: true }); // назад по экрану = «вперёд» для P2, смотрящего влево
tapP2({ 14: true });
tapP2({ 1: true });  // ◯
guard = awaitState(function () {
  const fin = ui().finish;
  return !!(fin && fin.phase === 'fatality');
}, 60);
assert(guard < 60, 'второй геймпад вводит комбинацию фаталити P2');
guard = awaitState(function () { return state() !== 'finish'; }, 220);
assert(guard < 220, 'фаталити P2 завершается');

console.log('== 4. Вибрация и Options второго геймпада ==');
let vib2 = null;
const pad2 = MK.Input.padState.vib2;
assert(!!pad2, 'второй геймпад виден в padState.vib2');
if (pad2) {
  pad2.vibrationActuator = { playEffect: function (type, params) { vib2 = params; } };
  MK.vibrate('p2', 120, 0.8, 0.4);
  assert(!!vib2 && vib2.strongMagnitude === 0.8, 'вибрация P2 направлена на второй геймпад');
}

tapP2({ 9: true }); // Options второго геймпада
assert(state() === 'menu', 'Options второго геймпада открывает меню');

console.log('== 5. Экран «Геймпады»: количество, индексы, id, подсветка ==');
for (let i = 0; i < 5; i++) tapP2({ 13: true }); // второй пад тоже ходит по меню
assert(ui().menuCursor === 5, 'в главном меню есть пункт «ГЕЙМПАДЫ»');
tapP2({ 0: true });
assert(state() === 'gamepads', 'пункт «ГЕЙМПАДЫ» открывает экран диагностики');
assert(MK.Input.padState.count === 2 && MK.Input.padState.list.length === 2,
  'экран видит два подключённых геймпада');
let list = MK.Input.padState.list;
assert(list[0].role === 'P1' && list[1].role === 'P2', 'пады подписаны как P1 и P2');
assert(list[0].index === 0 && list[1].index === 1, 'у падов разные индексы Gamepad API');
assert(list[0].id === 'Fake DualSense 0' && list[1].id === 'Fake DualSense 1',
  'у падов разные id для различения');

/* Один и тот же index дважды в массиве не должен считаться двумя падами. */
fakePads = [makePad(null, null, 0), makePad(null, null, 0)];
MK.Input.tick();
assert(MK.Input.padState.count === 1 && MK.Input.padState.list.length === 1,
  'дубли с одинаковым index считаются одним подключённым геймпадом');

/* Живая подсветка: нажатие на первый пад подсвечивает только его строку. */
fakePads = [makePad({ 0: true }, null, 0), makePad(null, null, 1)];
MK.Input.tick();
assert(MK.Input.padState.list[0].active === true && MK.Input.padState.list[1].active === false,
  'нажатие кнопки подсвечивает только нужный геймпад');
fakePads = [makePad(null, null, 0), makePad(null, null, 1)];
MK.Input.tick();
assert(MK.Input.padState.count === 2 && MK.Input.padState.list.length === 2,
  'после снятия дубля снова видны два пада');

tapP2({ 1: true }); // ◯ второго пада — назад
assert(state() === 'menu' && ui().menuCursor === 5, '◯ возвращает с экрана геймпадов в меню');

console.log('== 6. Онлайн: P2-клиент управляет своим бойцом первым геймпадом ==');
if (MK.Online && MK.Online._debugNetStart) {
  MK.Online._debugNetStart('yumi', 'robot', 'p2');
  assert(state() === 'fight' && MK.Online.active(), 'сетевой бой запущен на P2-клиенте');
  const nf = fighters();
  assert(nf.p2.char.id === 'yumi' && nf.p1.char.id === 'robot',
    'локальный P2 управляет своим бойцом, удалённый P1 — своим');
  assert(nf.p2.inputKey === 'p1' && nf.p1.inputKey === 'p2',
    'локальный ввод P2-клиента переназначен на P1-устройства');
  MK.Input.state.p1.armLo = true;
  let netInputs = null;
  for (let i = 0; i < 10; i++) netInputs = MK.Online.stepFrame();
  MK.Input.state.p1.armLo = false;
  assert(!!netInputs && netInputs.inputs2 && netInputs.inputs2.armLo,
    'первый геймпад/клавиатура P1 уходят по сети как ввод локального P2');
  assert(netInputs && netInputs.inputs1 && !netInputs.inputs1.armLo,
    'удалённый P1 не получает локальный ввод');
} else {
  assert(false, 'MK.Online доступен');
}

console.log('== 7. Исключения ==');
assert(frameErrors === 0, 'ни одного исключения за прогон (' + frameErrors + ')');
console.log('');
if (failures === 0) console.log('ДВА ГЕЙМПАДА: ВСЕ ПРОВЕРКИ ПРОШЛИ');
else { console.log('ПРОВАЛЕНО: ' + failures); process.exitCode = 1; }
