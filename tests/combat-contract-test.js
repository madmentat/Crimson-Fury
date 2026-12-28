'use strict';
/* =========================================================================
 * Crimson Fury — проверка нового контракта боя:
 *   - стрельба через весь экран по своему ярусу;
 *   - верхний выстрел пропускает присевшего, нижний — прыгнувшего;
 *   - фаталити-расстрел с дальней дистанции;
 *   - робот: масло/шестерёнки/пружины вместо крови;
 *   - отец Пегидий и монах Лобсанг играбельны, их суперы стреляют.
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
  AudioContext: undefined, webkitAudioContext: undefined
};
let fakePads = [];
const rafQueue = [];
const sandbox = {
  window: winStub,
  document: { getElementById: function (id) { return elements[id] || null; } },
  navigator: { getGamepads: function () { return fakePads; } },
  requestAnimationFrame: function (cb) { rafQueue.push(cb); return rafQueue.length; },
  setTimeout: setTimeout, clearTimeout: clearTimeout, console: console,
  Path2D: function () {} // last-bell.js рисует колокол через Path2D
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

const files = ['js/core.js', 'js/fighter.js', 'assets/fighters/physics.js', 'js/characters.js',
  'js/effects.js', 'js/bloodfx.js', 'assets/fighters/offline.js', 'assets/fighters/priest/last-bell.js', 'assets/fighters/monk/still-sun.js', 'js/sprites.js', 'js/stages.js',
  'js/renderer.js', 'js/ai.js', 'js/game.js'];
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
function makePad(pressed) {
  const buttons = [];
  for (let i = 0; i < 17; i++) {
    buttons.push({ pressed: !!(pressed && pressed[i]), value: (pressed && pressed[i]) ? 1 : 0 });
  }
  return { connected: true, id: 'Fake DualSense', index: 0, axes: [0, 0, 0, 0], buttons: buttons };
}
function padTap(buttons) {
  fakePads = [makePad(buttons)];
  pump(2);
  fakePads = [makePad(null)];
  pump(2);
}
function fire(type, code) {
  const ev = { code: code, repeat: false, preventDefault: function () {} };
  (winHandlers[type] || []).forEach(function (cb) { cb(ev); });
}
function hold(code) { fire('keydown', code); }
function release(code) { fire('keyup', code); }
function state() { return MK.Game.getState(); }
function ui() { return MK.Game.getUI(); }
function fighters() { return MK.Game.getFighters(); }
function projectiles() { return MK.Game.getProjectiles(); }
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

let p1, p2;
function resetPair() {
  release('ArrowDown');
  release('ArrowUp');
  p1.reset(100);
  p2.reset(850);
  MK.Effects.clear();
  pump(2);
}
function fireShot(id) {
  resetPair();
  p1.startAttack(p1.char.attacks[id]);
  pump(9);
  assert(projectiles().length > 0, id + ': снаряд появился');
}
function waitHealthDrop(maxFrames) {
  const hp = p2.health;
  for (let i = 0; i < (maxFrames || 100); i++) {
    pump(1);
    if (p2.health < hp) return i + 1;
  }
  return 0;
}
function particleTypes() {
  return new Set(MK.Effects.particles.map(function (p) { return p.type; }));
}
function installSpritePacks() {
  // В браузере паки загружает js/sprites.js через Image; в VM-тесте
  // подкладываем те же данные из offline.js, чтобы проверить парное
  // фаталити и его отрисовку без реальных картинок.
  if (!MK.localSprites || !MK.Sprites) return;
  for (const [gameId, packId] of Object.entries(MK.localSprites.bindings)) {
    const data = MK.localSprites.characters[packId];
    if (!data) continue;
    const images = {};
    for (const name in data.images) images[name] = { width: 384, height: 320 };
    MK.Sprites.packs.set(gameId, { data: data, images: images });
  }
}

/* ============================ 1. Колян против Бостона ============================ */
console.log('== 1. Стрельба и ярусы (Колян против Бостона) ==');
(winHandlers['DOMContentLoaded'] || []).forEach(function (cb) { cb(); });
pump(1);
padTap({ 13: true }); // AI -> 2 ИГРОКА
padTap({ 0: true });
assert(state() === 'select', 'выбор бойцов открыт');
padTap({ 15: true }); padTap({ 15: true }); // P1: 0 -> 1 -> 2 (КОЛЯН)
padTap({ 0: true });
padTap({ 0: true }); // P2 по умолчанию 3 (БОСТОН)
assert(state() === 'fight', 'бой Колян — Бостон начался');
pump(95);
let f = fighters();
p1 = f.p1; p2 = f.p2;
assert(p1.char.id === 'gopnik' && p2.char.id === 'robot', 'в бою Колян и Бостон');

/* Верхний выстрел по стоящему на другом конце экрана. */
fireShot('weaponRise');
const hitHigh = waitHealthDrop(100);
assert(hitHigh > 0, 'верхний выстрел попадает в стоящего через весь экран');
let types = particleTypes();
assert(types.has('oil') && types.has('gear') && types.has('spring'),
  'робот выбрасывает масло, шестерёнки и пружины');
assert(!types.has('blood') && !types.has('bone'), 'у робота нет крови и костей');

/* Верхний выстрел: присед уклоняет. */
fireShot('weaponRise');
hold('ArrowDown');
const highHp = p2.health;
pump(85);
release('ArrowDown');
assert(p2.health === highHp, 'верхний выстрел не попадает в присевшего');
assert(projectiles().length === 0, 'верхний выстрел ушёл за экран');

/* Нижний выстрел: стоящий получает урон. */
fireShot('weaponLow');
assert(waitHealthDrop(100) > 0, 'нижний выстрел попадает в стоящего');

/* Нижний выстрел: прыжок в нужный момент уклоняет. */
fireShot('weaponLow');
for (let i = 0; i < 100 && projectiles().length && projectiles()[0].x < 690; i++) pump(1);
hold('ArrowUp');
const lowHp = p2.health;
pump(55);
release('ArrowUp');
assert(p2.health === lowHp, 'нижний выстрел не попадает в прыгнувшего');

/* Средний выстрел: присед не уклоняет. */
fireShot('weaponPoint');
hold('ArrowDown');
const midHp = p2.health;
pump(80);
release('ArrowDown');
assert(p2.health < midHp, 'средний выстрел попадает по присевшему');

/* ============================ 2. Фаталити-расстрел ============================ */
console.log('== 2. Фаталити-расстрел с дальней дистанции ==');
resetPair();
p1.x = 100; p2.x = 850;
p2.health = 0; p2.isDead = true; p2.state = 'knockdown'; p2.hitBy = null;
p2.y = MK.GROUND; p2.airborne = false;
pump(5);
let fin = ui().finish;
assert(state() === 'finish' && !!fin, 'нокдаун открывает Finish Him');
assert(fin && fin.allow === true, 'Бостон можно добить');
assert(fin && fin.ranged === true && fin.inRange === true,
  'расстрел Бостона доступен с дальней дистанции');

/* Ввод Коляна: → → ◯. */
padTap({ 15: true });
padTap({ 15: true });
padTap({ 1: true });
let guard = awaitState(function () {
  const u = ui().finish;
  return !!(u && u.phase === 'fatality');
}, 60);
assert(guard < 60, 'комбинация срабатывает с дальней дистанции');
guard = awaitState(function () {
  const u = ui().finish;
  return !!(u && u.cutDone);
}, 80);
assert(guard < 80, 'голова Бостона отделяется');
types = particleTypes();
assert(types.has('oil') && types.has('gear') && types.has('spring'),
  'фаталити Бостона: масло, шестерёнки и пружины');
assert(!types.has('blood') && !types.has('bone'), 'фаталити Бостона без крови и костей');
assert(MK.Effects.heads.length > 0, 'голова Бостона стала отдельным объектом');

awaitState(function () { return state() !== 'finish'; }, 200);
padTap({ 9: true }); // Options/Menu из боя/конца раунда
pump(2);
assert(state() === 'menu', 'Options возвращает в меню');

/* ============================ 3. Отец Пегидий и монах Лобсанг ============================ */
console.log('== 3. Отец Пегидий и монах Лобсанг ==');
padTap({ 13: true }); // AI -> 2 ИГРОКА
padTap({ 0: true });
assert(state() === 'select', 'выбор бойцов открыт снова');
padTap({ 13: true }); // P1: 0 -> 3 (нижний ряд)
padTap({ 15: true }); // P1: 3 -> 4 (ОТЕЦ ПЕГИДИЙ)
padTap({ 0: true });
padTap({ 0: true }); // P2 по умолчанию 5 (МОНАХ ЛОБСАНГ)
assert(state() === 'fight', 'бой отец Пегидий — монах Лобсанг начался');
pump(95);
f = fighters();
p1 = f.p1; p2 = f.p2;
assert(p1.char.id === 'priest' && p1.char.name === 'ОТЕЦ ПЕГИДИЙ', 'отец Пегидий в бою');
assert(p2.char.id === 'monk' && p2.char.name === 'МОНАХ ЛОБСАНГ', 'монах Лобсанг в бою');
assert(Object.keys(p1.char.supS).join(',') === 'priest_thunder,priest_vortex,priest_judgement',
  'у отца Пегидия три супера');
assert(Object.keys(p2.char.supS).join(',') === 'monk_sun,monk_orbit,monk_echo',
  'у монаха Лобсанга три супера');

/* Молния: верхний снаряд на весь экран, присед уклоняет. */
resetPair();
p1.meter = 50;
p1.activateSuper();
pump(30);
assert(projectiles().length > 0, 'Молния отца Пегидия запущена');
let hp = p2.health;
pump(100);
assert(p2.health < hp, 'Молния попадает в стоящего монаха через весь экран');

resetPair();
p1.meter = 50;
p1.activateSuper();
pump(30);
hold('ArrowDown');
hp = p2.health;
pump(100);
release('ArrowDown');
assert(p2.health === hp, 'от Молнии можно присесть');

/* Солнечный диск монаха: верхний снаряд на весь экран. */
resetPair();
p2.meter = 50;
p2.activateSuper();
pump(30);
assert(projectiles().length > 0, 'Солнечный диск монаха запущен');
hp = p1.health;
pump(110);
assert(p1.health < hp, 'Солнечный диск попадает в стоящего отца Пегидия через весь экран');

/* ============================ 4. Парное фаталити Пегидия ============================ */
console.log('== 4. Фаталити холодным оружием: парная серия ==');
installSpritePacks();
resetPair();
p1.x = 300; p2.x = 360;
p2.health = 0; p2.isDead = true; p2.state = 'knockdown'; p2.hitBy = null;
p2.y = MK.GROUND; p2.airborne = false;
pump(5);
const finPriest = ui().finish;
assert(state() === 'finish' && !!finPriest, 'нокдаун отца Пегидия открывает Finish Him');
assert(finPriest && finPriest.inRange === true && finPriest.ranged === false,
  'фаталити отца Пегидия — только вблизи');
/* Ввод: вниз, вниз + верхняя рука. */
padTap({ 13: true });
padTap({ 13: true });
padTap({ 2: true });
let guardPriest = awaitState(function () {
  const u = ui().finish;
  return !!(u && u.phase === 'fatality');
}, 60);
assert(guardPriest < 60, 'комбинация запускает фаталити отца Пегидия');
assert(ui().finish && ui().finish.paired === true, 'используется парная серия finisher');
assert(p2.finishPose === 'lie', 'жертва переводится в лежачую позу');
guardPriest = awaitState(function () { return state() !== 'finish'; }, 300);
assert(guardPriest < 300, 'парное фаталити доигрывает до конца');
assert(MK.Effects.heads.length === 0, 'у отца Пегидия нет отрубания головы — колокол и дух');

console.log('== 5. Лобсанг: ввод, дистанция и белый лотос ==');
for (const [victimId, dist, reversed] of [['yumi', 52, false], ['robot', MK.STAGE_RIGHT - MK.STAGE_LEFT, true]]) {
  MK.Game.debugApi.spawn(reversed ? victimId : 'monk', reversed ? 'monk' : victimId, {dist});
  const pair = fighters();
  const monk = reversed ? pair.p2 : pair.p1, victim = reversed ? pair.p1 : pair.p2;
  pump(95);
  victim.health = 0;
  victim.isDead = true;
  victim.hitBy = null;
  pump(1);
  assert(ui().finish?.inRange && ui().finish.ranged, 'добивание доступно на дистанции ' + dist);
  const up = reversed ? 'ArrowUp' : 'KeyW';
  for (const key of [up, up, reversed ? 'Numpad3' : 'KeyI']) {
    hold(key); pump(1); release(key); pump(1);
  }
  assert(!monk.airborne && ui().finish?.paired, 'два нажатия вверх запускают солнечный диск');
  const elapsed = awaitState(() => victim.finishPose === 'lotus', 220);
  assert(elapsed < 220, 'тело исчезает в момент взрыва');
  const types = particleTypes();
  assert(types.has(reversed ? 'oil' : 'blood'), 'частицы соответствуют типу противника');
  awaitState(() => state() !== 'finish', 180);
  assert(victim.finishPose === 'lotus' && state() === 'roundEnd', 'лотос остаётся после добивания');
  assert(MK.Effects.heads.length === 0, 'парная сцена завершается без обычного отсечения головы');
}

console.log('== 6. Исключения ==');
assert(frameErrors === 0, 'ни одного исключения за прогон (' + frameErrors + ')');
console.log('');
if (failures === 0) console.log('КОНТРАКТ БОЯ: ВСЕ ПРОВЕРКИ ПРОШЛИ');
else { console.log('ПРОВАЛЕНО: ' + failures); process.exitCode = 1; }
