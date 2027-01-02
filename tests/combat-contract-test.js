'use strict';
/* =========================================================================
 * Crimson Fury — проверка нового контракта боя:
 *   - стрельба через весь экран по своему ярусу;
 *   - верхний выстрел пропускает присевшего, нижний — прыгнувшего;
 *   - фаталити-расстрел с дальней дистанции;
 *   - робот: масло/шестерёнки/пружины вместо крови;
 *   - защитная молитва и Божья кара Пигидия, три супера Бостона.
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

console.log('== Суперы Бостона ==');
resetPair();
p1.x=390; p2.x=560; p2.meter=100;
hold('ArrowRight'); hold('NumpadEnter');
pump(1);
release('ArrowRight'); release('NumpadEnter');
assert(p2.currentAttack?.dashSpeed && p2.meter===35, 'назад + супер выбирает рывок за 65 при полной шкале');
pump(17);
assert(p2.x<490 && p1.health<p1.maxHealth && p1.state==='knockdown',
  'рывок сокращает расстояние и валит соперника ударом корпуса');

resetPair();
p1.x=290; p2.x=640; p2.meter=100;
hold('NumpadEnter'); pump(1); release('NumpadEnter');
assert(p2.currentAttack?.ability==='overload' && p2.meter===0, 'полная шкала запускает перегрузку за 100');
pump(37);
assert(p1.health===p1.maxHealth, 'волне нужно время, чтобы дойти до цели');
pump(20);
assert(p1.health===p1.maxHealth-Math.round(p1.maxHealth*.28), 'волна снимает 28% максимального здоровья');
pump(24);
assert(p2.overheatTimer>0 && p2.movementFactor()===.78, 'после восстановления Бостон движется на 22% медленнее');
pump(151);
assert(p2.overheatTimer===0 && p2.movementFactor()===1, 'перегрев проходит самостоятельно');

resetPair();
p2.meter=100; p2.activateSuper({},p1);
pump(80);
assert(p1.health===p1.maxHealth, 'перегрузка ограничена радиусом');

resetPair();
p1.x=420; p2.x=650; p2.meter=100;
p2.activateSuper({},p1);
hold('KeyS'); hold('KeyA');
pump(55);
release('KeyA'); release('KeyS');
assert(p1.health===p1.maxHealth-MK.CHIP_DAMAGE_SUPER, 'низкий блок держит перегрузку с обычным чип-уроном');

resetPair();
p1.x=370; p2.x=570; p2.meter=100;
hold('ArrowDown'); hold('NumpadEnter'); pump(1);
release('ArrowDown'); release('NumpadEnter');
assert(p2.currentAttack?.ability==='copy' && p2.meter===20, 'вниз + супер выпускает мини-Бостона за 80');
awaitState(()=>p1.shockTimer>0,100);
const shockDamage=Math.max(1,Math.round(p2.char.attacks.LP.dmg*MK.DAMAGE_SCALE))*.08;
assert(p1.shockTimer===120 && p1.movementFactor()===.94, 'первый разряд замедляет на 6% на две секунды');
assert(Math.abs(p1.maxHealth-p1.health-shockDamage)<.00001, 'разряд наносит 8% урона обычного прямого Бостона');
const shockedHp=p1.health;
pump(72);
assert(p1.health<shockedHp-shockDamage, 'копия подбегает и атакует руками');
pump(450);
const expiredHp=p1.health;
pump(80);
assert(p1.health===expiredHp && p1.shockTimer===0, 'мини-Бостон исчезает, замедление снимается');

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

/* ============================ 3. Отец Пигидий и монах Лобсанг ============================ */
console.log('== 3. Отец Пигидий и монах Лобсанг ==');
padTap({ 13: true }); // AI -> 2 ИГРОКА
padTap({ 0: true });
assert(state() === 'select', 'выбор бойцов открыт снова');
padTap({ 13: true }); // P1: 0 -> 3 (нижний ряд)
padTap({ 15: true }); // P1: 3 -> 4 (ОТЕЦ ПИГИДИЙ)
padTap({ 0: true });
padTap({ 0: true }); // P2 по умолчанию 5 (МОНАХ ЛОБСАНГ)
assert(state() === 'fight', 'бой отец Пигидий — монах Лобсанг начался');
pump(95);
f = fighters();
p1 = f.p1; p2 = f.p2;
assert(p1.char.id === 'priest' && p1.char.name === 'ОТЕЦ ПИГИДИЙ', 'отец Пигидий в бою');
assert(p2.char.id === 'monk' && p2.char.name === 'МОНАХ ЛОБСАНГ', 'монах Лобсанг в бою');
assert(Object.keys(p1.char.supS).join(',') === 'priest_faith,priest_judgement',
  'у отца Пигидия молитва и Божья кара');
assert(Object.keys(p2.char.supS).join(',') === 'monk_sun,monk_orbit,monk_echo',
  'у монаха Лобсанга три супера');

resetPair();
p1.x=440; p2.x=504; p1.meter=100;
hold('KeyA'); hold('Enter'); pump(1);
release('KeyA'); release('Enter');
assert(p1.currentAttack?.ability==='faith' && p1.meter===50 && p1.faithTimer===150,
  'назад + супер включает молитву за 50 даже при полной шкале');
assert(!p2.tryGrab(p1,'throw') && !p1.grabbed, 'бросок не захватывает Пигидия внутри защиты');
pump(1);
assert(p2.health<p2.maxHealth && p1.health===p1.maxHealth, 'молния наказывает за попытку броска');
pump(18);
p1.x=440; p2.x=504;
const hpAfterThrow=p2.health;
hold('Numpad1'); pump(1); release('Numpad1');
pump(35);
assert(p2.health<hpAfterThrow && p1.health===p1.maxHealth, 'рукопашный удар также поглощается и вызывает молнию');
p2.x=p1.x+210; p2.meter=50;
p2.activateSuper({},p1);
pump(27);
assert(projectiles().length>0, 'монах выпускает снаряд после анимации молитвы');
const hpBeforeShot=p2.health;
pump(35);
assert(projectiles().length===0 && p2.health<hpBeforeShot && p1.faithTimer>0 && p1.health===p1.maxHealth,
  'молитва гасит снаряд и вызывает молнию в стрелявшего');
pump(80);
p1.meter=50;
assert(!p1.activateSuper(), 'молитва доступна один раз в раунде');

resetPair();
p1.meter=50;
assert(p1.availableSuper()?.[0]==='priest_faith', 'новый раунд восстанавливает молитву');
p1.meter=100;
p1.activateSuper({},p2);
hold('ArrowRight'); pump(60); release('ArrowRight');
assert(p2.health===p2.maxHealth, 'если вовремя уйти из отмеченной зоны, Божья кара промахивается');
resetPair();
p1.meter=100;
assert(p1.availableSuper()?.[0]==='priest_faith', 'промах тоже расходует Божью кару на весь бой');

p1.matchSupers.clear(); // вторая постановка ульты для проверки попадания
p1.activateSuper({},p2);
hold('ArrowDown'); hold('ArrowRight');
pump(35);
assert(p2.blockLow && p2.health===p2.maxHealth, 'перед молнией есть окно в 36 кадров, низкий блок держится');
pump(1);
release('ArrowRight'); release('ArrowDown');
assert(p2.health===p2.maxHealth-Math.round(p2.maxHealth*.33), 'Божья кара проходит через блок и снимает 33% максимального здоровья');

/* Солнечный диск монаха: верхний снаряд на весь экран. */
resetPair();
p2.meter = 50;
p2.activateSuper();
pump(30);
assert(projectiles().length > 0, 'Солнечный диск монаха запущен');
const hp = p1.health;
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

console.log('== 6. Тлауиколь: оковы, суперы и фаталити ==');
MK.Game.debugApi.spawn('tlauikol','kenji',{dist:100});
({p1,p2}=fighters());
pump(95);
p1.x=410;p2.x=486;
hold('KeyK');pump(1);release('KeyK');
pump(9);
assert(p1.shackleSegments===1 && p2.health<p2.maxHealth,'урон джеба палицей заполняет один сегмент');
const jab=p2.char.attacks.LP;
p1.takeHit(jab,p2,false);
assert(p1.shackleSegments===2,'полученный урон заполняет сегмент');
p1.takeHit(jab,p2,true);
assert(p1.shackleSegments===3,'чип-урон также ослабляет оковы');
pump(24);
assert(p1.movementFactor()===1 && p1.shackleTimer===0,'три сегмента дают прибавку к бегу, усиление ещё закрыто');
p1.x=330; p2.x=750;
hold('KeyD');pump(1);release('KeyD');pump(1);
const runStart=p1.x;
hold('KeyD');pump(1);release('KeyD');
assert(Math.abs(p1.x-runStart-6.2*1.05)<.0001,'в движении бег на трёх сегментах быстрее на 5%');
p1.takeHit(jab,p2,false);
p1.takeHit(jab,p2,false);
assert(p1.shackleTimer===240 && p1.damageFactor()===1.1 && p1.movementFactor()===1.15,
  'пять сегментов включают Разрыв оков на 240 кадров');
pump(34);
p1.meter=40;
hold('Enter');pump(1);release('Enter');
assert(p1.currentAttack?.projectileStyle==='obsidian' && p1.meter===0,
  'Осколок в Разрыве стоит 40 и доступен с клавиатуры');
pump(215);
assert(p1.shackleTimer===0 && p1.shackleSegments===0,'после усиления шкала готова к новому циклу');

resetPair();
p1.x=380;p2.x=565;p1.meter=50;
p1.activateSuper({},p2);
hold('ArrowRight');pump(37);release('ArrowRight');
assert(p2.health<p2.maxHealth,'нижний Осколок проходит под стоячим блоком');
resetPair();
p1.x=380;p2.x=565;p1.meter=50;
p1.activateSuper({},p2);
hold('ArrowDown');hold('ArrowRight');pump(37);release('ArrowRight');release('ArrowDown');
assert(p2.health===p2.maxHealth-3,'низкий блок получает только чип Осколка');

resetPair();
p1.x=380;p2.x=559;p1.meter=100;
hold('KeyS');hold('Enter');pump(1);release('Enter');release('KeyS');
assert(p1.currentAttack?.guardCrush && p1.meter===35,'вниз + супер выбирает Рывок пленника за 65');
hold('ArrowDown');hold('ArrowRight');pump(24);release('ArrowDown');release('ArrowRight');
assert(p2.health<p2.maxHealth-MK.CHIP_DAMAGE_SUPER && p2.state==='hitstun',
  'рывок сокращает дистанцию и вскрывает блок');

function circle(x1,x2) {
  resetPair();
  p1.x=x1;p2.x=x2;p1.meter=100;
  hold('KeyD');hold('Enter');pump(1);release('KeyD');release('Enter');
  assert(p1.meter===20 && p1.currentAttack?.ability==='obsidianCircle','вперёд + супер выбирает Жертвенный круг');
}
circle(410,485);
pump(14);
assert(!p2.tryGrab(p1,'throw'),'Жертвенный круг ловит близкий бросок');
pump(1);
assert(p2.state==='knockdown' && p1.health===p1.maxHealth,'контратака сбивает с ног и поглощает выпад');
circle(410,504);
pump(8);
hold('ArrowUp');pump(1);release('ArrowUp');
pump(22);
assert(p2.health<p2.maxHealth,'шипы достают соперника в прыжке в ближнем радиусе');
circle(410,570);
pump(29);
assert(p2.health===p2.maxHealth,'вне круга шипы не попадают');

for (const crouch of [false,true]) {
  resetPair();
  p1.meter=100;
  p1.activateSuper({},p2);
  if(crouch) hold('ArrowDown');
  pump(14);
  assert(projectiles().length===0,'перед прыжком ягуара видна пауза в 15 кадров');
  pump(42);
  if(crouch) release('ArrowDown');
  const expected=crouch?p2.maxHealth:p2.maxHealth-Math.round(p2.maxHealth*.27);
  assert(p2.health===expected,crouch?'присед пропускает ягуара':'ягуар наносит 27% максимального здоровья через экран');
}
resetPair();
p1.x=400;p2.x=460;
assert(p1.tryGrab(p2,'throw') && p1.throwMotion?.style==='hip','ближний захват запускает отдельный бросок через бедро');
pump(26);
assert(p2.x<p1.x && p2.health<p2.maxHealth,'бросок проводит соперника через бедро и роняет с другой стороны');

const drawPart=MK.Sprites.drawPart;
for (const direction of [1,-1]) {
  const catFrames=new Map();
  MK.Sprites.drawPart=function (ctx,id,frame,x,...rest) {
    if (frame.startsWith('jaguar_') && !catFrames.has(frame)) catFrames.set(frame,x);
    return drawPart.call(this,ctx,id,frame,x,...rest);
  };
  MK.Game.debugApi.spawn('tlauikol','kenji',{dist:65});
  ({p1,p2}=fighters());
  pump(95);
  p2.x=direction===1?MK.STAGE_RIGHT:MK.STAGE_LEFT;
  p1.x=p2.x-direction*60;
  p1.facing=direction;
  const pinnedX=p2.x;
  p2.health=0;p2.isDead=true;pump(2);
  const back=direction===1?'KeyA':'KeyD';
  for (const key of [back,back,'KeyI']) {
    hold(key);pump(1);release(key);pump(1);
  }
  const edge=direction===1?'правый край':'левый край';
  assert(ui().finish?.phase==='fatality' && ui().finish.timer>=245,edge+' — команда запускает Пир ягуара');
  pump(142);
  assert(p2.finishPose==='lie' && particleTypes().has('blood'),edge+' — ягуар достигает поваленной цели');
  assert(p2.bloodOverlay>.9 && MK.BloodFX.groundCount()>0,
    edge+' — тарантино-кровь: артериальные фонтаны пропитали тело, лужа на полу');
  const cat=catFrames.get('jaguar_bite_low');
  assert(direction*(p1.x-p2.x)>120 && direction*(p2.x-cat)>120 &&
    direction*(pinnedX-p2.x)>140,edge+' — бросок от стены, жертва между бойцом и ягуаром');
  assert(cat-120>=MK.STAGE_LEFT && cat+120<=MK.STAGE_RIGHT,
    edge+' — ягуар целиком помещается на арене');
  pump(108);
  const order=[...catFrames.keys()];
  assert(order.indexOf('jaguar_gather')>=0 &&
    order.indexOf('jaguar_bite_tug')>order.indexOf('jaguar_bite_low') &&
    order.indexOf('jaguar_bloodied')>order.indexOf('jaguar_bite_tug') &&
    order.indexOf('jaguar_sit')>order.indexOf('jaguar_bloodied') &&
    order.indexOf('jaguar_paw')>order.indexOf('jaguar_sit') &&
    order.indexOf('jaguar_lick')>order.indexOf('jaguar_paw'),edge+' — рывок, укусы, поднятая морда и умывание');
  pump(10);
  assert(state()==='roundEnd' && !MK.Effects.heads.length,edge+' — добивание доигрывает до конца');
  catFrames.clear();
  pump(2);
  const rem=MK.Game.debugApi.remains();
  assert(rem && rem.frame==='jaguar_sit' && catFrames.has('jaguar_sit'),
    edge+' — после сцены кот остаётся на арене и сидит у добычи');
}
MK.Sprites.drawPart=drawPart;

console.log('== 7. Сигрюн: взвешивание, копьё, щит и вороны ==');
MK.Game.debugApi.spawn('sigrun','kenji',{dist:120});
({p1,p2}=fighters());pump(95);
p1.x=390;p2.x=525; p2.facing=-1;
hold('ArrowDown');hold('ArrowRight');pump(81);release('ArrowRight');release('ArrowDown');
assert(p1.isWeighed(),'длительный блок соперника наполняет скрытый счётчик');
const weighted=p1.damageFactor(p1.char.supS.sigrun_arc.atk);
assert(weighted===1.15 && p1.damageFactor(p1.char.attacks.LP)===1,'Взвешивание усиливает только суперы');
p2.startAttack(p2.char.attacks.LP);pump(34);
assert(!p1.isWeighed(),'атаки снижают Взвешивание ниже порога');

resetPair();p1.x=340;p2.x=635;
p1.startAttack(p1.char.attacks.weaponRise);pump(14);
assert(projectiles().length>0 && p1.spearRecall?.due===90,'метание выпускает верхнее копьё, возврат через 1,5 секунды');
pump(30);
p1.startAttack(p1.char.attacks.MP);
assert(p1.currentAttack===p1.char.attacks.MP && !p1.currentAttack.spear,
  'пока копьё в полёте, боковой взмах делается тем же топором');
pump(65);
assert(!p1.spearRecall,'копьё снова доступно после возврата');

/* Метание и удары копьём расходуют стамину. */
const spear=p1.char.attacks.weaponRise;
assert(spear.dmg>=18 && spear.staminaCost>=30,'метание копья бьёт больно и стоит дорогой стамины');
assert(p1.char.attacks.weaponPoint.staminaCost>0 && p1.char.attacks.L.staminaCost>0,
  'удары копьём тоже платят стамину');
assert(!p1.char.attacks.bellyPunch.staminaCost && !p1.char.attacks.MP.staminaCost,
  'обычные атаки щитом и топором бесплатны');
resetPair();p1.x=340;p2.x=635;pump(2);
p1.stamina=spear.staminaCost-1;
assert(p1.startAttack(p1.char.attacks.weaponRise)===false,'бросок без стамины не выходит');
p1.stamina=MK.STAMINA_MAX;pump(2);
assert(p1.startAttack(p1.char.attacks.weaponRise)!==false &&
  p1.stamina===MK.STAMINA_MAX-spear.staminaCost,'бросок со стаминой выходит и списывает стоимость');
awaitState(()=>!!p1.spearRecall,30);
awaitState(()=>!p1.spearRecall,130);
const beforeMelee=p1.stamina;
p1.startAttack(p1.char.attacks.weaponPoint);
assert(p1.stamina<beforeMelee && p1.currentAttack===p1.char.attacks.weaponPoint,
  'тычок копьём списывает стамину');

resetPair();p1.x=400;p2.x=570;p1.meter=100;
hold('KeyS');hold('Enter');pump(1);release('Enter');release('KeyS');
assert(p1.currentAttack===p1.char.supS.sigrun_lightning.atk && p1.meter===35,'вниз + супер выбирает Копьё валькирии за 65');
hold('ArrowRight');pump(39);release('ArrowRight');
assert(p2.health===p2.maxHealth-5 && p2.state==='hitstun' && p1.spearRecall?.due===120,
  'наэлектризованное копьё раскрывает верхний блок, наносит чип и возвращается через 2 секунды');
pump(125);

resetPair();p1.x=440;p2.x=529;p1.meter=80;
hold('KeyD');hold('Enter');pump(1);release('Enter');release('KeyD');
pump(10);
p2.startAttack(p2.char.attacks.weaponPoint);pump(15);
assert(p1.health===p1.maxHealth,'Круг щита гасит удар спереди');
assert(!p1.shieldGuards(p1.x-90),'Круг щита оставляет спину открытой');
p2.reset(350);p2.facing=1;p2.startAttack(p2.char.attacks.weaponPoint);pump(16);
assert(p1.health<p1.maxHealth,'удар за спиной действительно прерывает защиту');

resetPair();p1.x=275;p2.x=690;p1.meter=100;
p1.activateSuper({},p2);
pump(49);
assert(p1.aerialPose && p2.aerialPose && p2.y<MK.GROUND,'ультимативный рывок ловит цель и поднимает обоих в воздух');
pump(80);
assert(p2.health===p2.maxHealth-Math.round(p2.maxHealth*.30) && !p1.aerialPose,
  'серия Выбора Валькирии и финальный бросок снимают ровно 30% максимального здоровья');

resetPair();p1.x=275;p2.x=690;p1.meter=100;
p1.activateSuper({},p2);
hold('ArrowDown');pump(46);release('ArrowDown');
assert(p2.health===p2.maxHealth && p1.spearRecall?.fixed && p1.spearRecall.due===90,
  'присед пропускает Выбор Валькирии, копьё остаётся на земле на 1,5 секунды');
pump(95);
assert(!p1.spearRecall,'копьё восстанавливается после промаха');

resetPair();p1.x=400;p2.x=459;
assert(p1.tryGrab(p2,'throw') && p1.throwMotion?.style==='spearHook','захват древком включает отдельный бросок');
pump(31);
assert(p2.x<p1.x,'Сигрюн перебрасывает захваченную цель через себя');

MK.Game.debugApi.spawn('sigrun','kenji',{dist:380});
({p1,p2}=fighters());pump(95);p2.health=0;p2.isDead=true;pump(2);
for(const key of ['KeyA','KeyA','KeyI']) {hold(key);pump(1);release(key);pump(1);}
assert(ui().finish?.phase==='fatality' && ui().finish.timer>=208,'назад, назад + верхняя рука запускает Пир Валькирии');
assert(Math.abs(p1.x-p2.x)>200,'призыв воронов срабатывает и с другого конца экрана');
pump(114);
assert(p2.y===MK.GROUND && p2.finishPose==='lie' && particleTypes().has('blood'),
  'Сигрюн не трогает жертву: поваленное тело, вороны клюют с места');
assert(MK.BloodFX.groundCount()>0 && p2.bloodOverlay>.5,
  'клювы воронов пропитали жертву: лужи крови и намокшее тело');
assert(p2.devourAlpha===1,'тело держится целым во время клювов — без плавления');
const alphas=[];
for (let i=0;i<40;i++) { alphas.push(p2.devourAlpha); pump(1); }
assert(alphas.every(a=>a===1||a===0),
  'исчезновение резкое: промежуточных прозрачностей нет');
assert(MK.Effects.skeletonFrame(p2)==='bones_lie',
  'резко: было тело — стал скелет');
assert(MK.Effects.skeletonScale(p2)===p2.char.bodyH/256 &&
  MK.Effects.skeletonScale({char:{bodyH:104}})<MK.Effects.skeletonScale(p2),
  'масштаб скелета подгоняется под рост персонажа');
awaitState(()=>state()==='roundEnd',80);
assert(state()==='roundEnd' && p2.finishPose==='lie' && !MK.Effects.heads.length,'вороны улетают после удара о колено');
assert(p2.devourAlpha===0,'поглощённая жертва исчезла');
assert(MK.Effects.skeletonFrame(p2)==='bones_lie',
  'после поглощения на полу остаётся скелет');

console.log('== Ответ Бостона на звериные фаталити ==');
{
  const birdFrames=new Map(), catFrames=new Map(), arcs=[];
  const addLightning=MK.Effects.addLightning;
  MK.Effects.addLightning=function (x,y,toX,toY,kind) {
    if (kind==='machine') arcs.push({x,y,toX,toY});
    return addLightning.call(this,x,y,toX,toY,kind);
  };
  MK.Sprites.drawPart=function (ctx,id,frame,x,y,angle,height,facing,variant) {
    const drawn=drawPart.call(this,ctx,id,frame,x,y,angle,height,facing,variant);
    if (drawn && frame.startsWith('raven_')) {
      if (!birdFrames.has(frame)) birdFrames.set(frame,[]);
      birdFrames.get(frame).push({x,y,facing});
    }
    if (drawn && frame.startsWith('jaguar_') && !catFrames.has(frame)) {
      catFrames.set(frame,{x,y,facing});
    }
    return drawn;
  };
  for (const dir of [1,-1]) {
    MK.Game.debugApi.spawn('sigrun','robot',{dist:380});
    ({p1,p2}=fighters());pump(95);
    p2.x=dir===1?MK.STAGE_RIGHT:MK.STAGE_LEFT;
    p1.x=p2.x-dir*380;
    const victimX=p2.x;
    birdFrames.clear();
    arcs.length=0;
    assert(MK.Game.debugApi.finish({}),'Пир Валькирии запускается у края против Бостона');
    pump(112);
    const feathers=MK.Effects.particles.filter(p=>p.type==='feather');
    assert(arcs.length===4 && arcs.every(a=>Math.abs(a.x-victimX)<=26),'оба разряда исходят от Бостона');
    assert(feathers.some(p=>p.vx<-1) && feathers.some(p=>p.vx>1),'перья разлетаются в обе стороны');
    assert(['raven_skeleton_spread','raven_skeleton_bent'].every(name=>birdFrames.has(name)),
      'в разряде видны обе позы скелета');
    assert(p2.x===victimX && p2.finishPose==='lie' && p2.devourAlpha===1 && !MK.Effects.skeletonFrame(p2),
      'броня Бостона остаётся на месте и целиком видна');
    pump(107);
    assert(state()==='roundEnd' && MK.BloodFX.groundCount()===0,'вороны гибнут, не повреждая тело');
    const dead=['raven_dead_side','raven_dead_back'];
    assert(dead.every(name=>{
      const pose=birdFrames.get(name)?.at(-1);
      return pose?.y===MK.GROUND && pose.x>=MK.STAGE_LEFT+34 && pose.x<=MK.STAGE_RIGHT-34;
    }),'два ворона остаются на полу в пределах арены');
    assert(birdFrames.get(dead[0]).at(-1).x<birdFrames.get(dead[1]).at(-1).x,'тушки упали по разные стороны');
    awaitState(()=>state()==='fight',121);
    birdFrames.clear();
    pump(1);
    assert(state()==='fight' && !birdFrames.size,'в новом раунде тушки убраны');

    MK.Game.debugApi.spawn('tlauikol','robot',{dist:65});
    ({p1,p2}=fighters());pump(95);
    p2.x=dir===1?MK.STAGE_RIGHT:MK.STAGE_LEFT;
    p1.x=p2.x-dir*60;
    catFrames.clear();
    assert(MK.Game.debugApi.finish({}),'Пир ягуара запускается против Бостона');
    pump(142);
    const sniff=catFrames.get('jaguar_sniff_low');
    assert(sniff?.facing===dir && dir*(p2.x-sniff.x)>100 && p2.finishPose==='lie',
      'ягуар подошёл к лежащему Бостону и нюхает его');
    assert(MK.Effects.particles.length===0 && MK.BloodFX.groundCount()===0 && p2.bloodOverlay===0,
      'во время обнюхивания нет укусов и повреждений');
    pump(119);
    const order=[...catFrames.keys()];
    assert(state()==='roundEnd' && order.indexOf('jaguar_turn')>order.indexOf('jaguar_sniff_low') &&
      order.indexOf('jaguar_clean_sit')>order.indexOf('jaguar_turn') &&
      order.indexOf('jaguar_clean_lick')>order.indexOf('jaguar_clean_paw'),
      'ягуар разворачивается, садится и умывается');
    assert(catFrames.get('jaguar_clean_lick').facing===-dir &&
      order.every(name=>!/(bite|feed|bloodied)/.test(name)) &&
      MK.BloodFX.groundCount()===0 && p2.bloodOverlay===0,'ягуар отвернулся и не стал кусать Бостона');
    const rem=MK.Game.debugApi.remains();
    assert(rem && rem.frame==='jaguar_clean_sit',
      'после сцены кот остаётся на арене и отворачивается умываться');
    catFrames.clear();
    pump(2);
    assert(catFrames.has('jaguar_clean_sit'),
      'кот рисуется и после окончания сцены');
    awaitState(()=>state()==='fight',121);
    assert(!MK.Game.debugApi.remains(),'в новом раунде кот убран с арены');
  }
  MK.Sprites.drawPart=drawPart;
  MK.Effects.addLightning=addLightning;
}

/* ============================ 8d. Конец матча: выбор бойцов ============================ */
console.log('== 8d. Конец матча: страница выбора бойцов ==');
MK.Game.debugApi.spawn('tlauikol','kenji',{dist:80});
({p1,p2}=fighters());pump(95);
MK.Game.debugApi.setWins(1,0);
assert(MK.Game.debugApi.finish({}),'пир ягуара запускается на матчболе');
awaitState(()=>state()==='gameOver',400);
const remDuring=MK.Game.debugApi.remains();
assert(remDuring && remDuring.frame==='jaguar_sit',
  'кот остаётся на арене и во время показа победы матча');
awaitState(()=>state()==='select',220);
assert(state()==='select' && MK.Game.debugApi.remains()===null,
  'после матча — страница выбора бойцов, кот убран');

console.log('== 8. Сигрюн: базовые механики по общему шаблону ==');
MK.Game.debugApi.spawn('sigrun','kenji',{dist:73});
({p1,p2}=fighters());pump(95);
const axe=p1.char.attacks;
const press=(key)=>{hold(key);pump(1);release(key);pump(1);};
press('KeyK');
assert(p1.currentAttack===axe.LP && axe.LP.bodyPunch,
  'нижняя рука начинает серию сечкой топором');
press('KeyP');
assert(awaitState(()=>p1.currentAttack===axe.MP,20)<20,
  'средний удар продолжает серию боковым взмахом');
press('KeyI');
assert(awaitState(()=>p1.currentAttack===axe.HP,24)<24,
  'верхняя рука завершает серию апперкотом');
assert(!!p1.char.combos.upper_chain && !!p1.char.combos.spin_chain,
  'универсальные серии прямых и вертушки есть как у всех');

resetPair();p1.x=425;p2.x=495;p1.facing=1;p2.facing=-1;
hold('KeyD');press('KeyI');
assert(p1.currentAttack===axe.bellyPunch && axe.bellyPunch.heightRange==='high' &&
  axe.bellyPunch.boxY<-30,'вперёд + верхняя рука бьёт торцом щита в лицо');
release('KeyD');
press('KeyK');
const slash=awaitState(()=>p1.currentAttack===axe.LP,20);
assert(slash<20,'щит отменяется в удар топором после контакта');
press('KeyJ');
const spin=awaitState(()=>p1.currentAttack===axe.K,24);
assert(spin<24,'вертушка с разворота продолжает связку после сечки');
const launched=awaitState(()=>p2.airborne,34);
assert(launched<34,'финальная вертушка подбрасывает соперника');
assert(p1.comboName==='Ледяной приговор',
  'связка щит+сечка+вертушка попадает и запускает именованное комбо');
resetPair();p1.x=400;p2.x=620;
hold('KeyD');press('KeyI');release('KeyD');press('KeyK');pump(10);
assert(p1.currentAttack===axe.bellyPunch && !p1.hasHit && p1.attackBuffer==='LP',
  'при промахе щит не отменяется в топор, сечка уходит в буфер');
resetPair();p1.x=435;p2.x=495;p1.facing=1;p2.facing=-1;
const seqLen = () => (p1.comboSeq || []).length;
const chainHit = (key, back, want) => {
  if (back) hold('KeyA');
  press(key);
  if (back) release('KeyA');
  return awaitState(() => seqLen() >= want, 40);
};
assert(chainHit('KeyI', false, 1) < 40 && chainHit('KeyK', false, 2) < 40 &&
  chainHit('KeyK', false, 3) < 40 && chainHit('KeyL', false, 4) < 40 &&
  chainHit('KeyL', false, 5) < 40 && chainHit('KeyO', true, 6) < 40,
  'длинная связка: апперкот, сечка, сечка, два пинка и вертушка подряд достают');
assert(p2.airborne && p1.comboName === 'Исход валькирии',
  'шесть ударов попадают и вертушка с разворота завершает «Исход валькирии»');

console.log('== 8b. Сидячий блок остаётся сидячим; Menu возвращает в бой ==');
{
  MK.Game.debugApi.spawn('sigrun','yumi',{dist:70});
  ({p1,p2}=fighters());pump(95);
  /* P2 (второй геймпад) сидит в блоке: dpad вниз+вправо, Юми смотрит влево.
     Второй пад обязан иметь другой index, иначе дедупликация падов
     отбросит его как дубль первого. */
  const padCrouch=makePad([0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,1]);
  padCrouch.index=1;
  fakePads=[makePad(null), padCrouch];
  pump(3);
  assert(p2.blocking && p2.blockLow && p2.state==='crouch',
    'сидячий блок активен (P2 с геймпада)');
  /* Прямой P1 в блок: mid держит любой блок — кропалика + blockstun. */
  press('KeyK');
  awaitState(()=>p2.state==='blockstun',20);
  assert(p2.blockStunLow===true,'флаг blockStunLow выставлен при блоке сидя');
  const pack=MK.Sprites.packs.get('yumi');
  const seated=new Set(['crouch','low_block']);
  const poseAt=t=>MK.Sprites.select(p2,pack.data,t).image;
  assert(seated.has(poseAt(0)) && seated.has(poseAt(5)),
    'во время blockstun рисуется сидячая поза ('+poseAt(0)+'/'+poseAt(5)+
    '), а не стоячий блок');
  awaitState(()=>p2.state==='crouch'||p2.state==='idle',40);
  assert(p2.state==='crouch' && p2.blockStunLow===false,
    'после блока персонаж остаётся в приседе, пока держится вниз');
  fakePads=[makePad(null), makePad(null)];
  pump(3);
  assert(p2.state==='idle','вниз отпущено — персонаж встал');

  for (const keepBack of [true,false]) {
    MK.Game.debugApi.spawn('yumi','sigrun',{dist:66});
    ({p1,p2}=fighters());pump(95);
    const padDown=makePad({13:true});
    padDown.index=1;
    fakePads=[makePad(null),padDown];pump(2);
    const sprites=MK.Sprites.packs.get('sigrun').data;
    const pose=()=>MK.Sprites.select(p2,sprites,0).image;
    assert(p2.state==='crouch' && !p2.blocking && pose()==='crouch_open',
      'обычный присед Сигрюн открывает корпус');
    fakePads=[makePad(null),padCrouch];pump(2);
    p2.spearCatch=6;
    assert(p2.blockLow && pose()==='shield_low',
      'нижний блок показывает щит даже при возврате копья');
    press('KeyK');
    awaitState(()=>p2.state==='blockstun',20);
    assert(p2.blockStunLow && pose()==='shield_low_recoil',
      'при попадании в нижний блок Сигрюн принимает удар на щит');
    if (!keepBack) fakePads=[makePad(null),padDown];
    awaitState(()=>p2.state==='crouch',40);
    assert(p2.blocking===keepBack && pose()===(keepBack?'shield_low':'crouch_open'),
      'после попадания поза сразу следует удерживаемому направлению');
    fakePads=[];
  }

  /* Кнопка Menu: из боя открывает меню, из меню возвращает в бой. */
  MK.Game.debugApi.spawn('sigrun','yumi',{dist:70});
  ({p1,p2}=fighters());pump(95);
  const menuPad=[makePad([0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0])];
  fakePads=menuPad;
  pump(2);
  assert(state()==='menu','кнопка Menu открывает меню из боя');
  fakePads=[makePad(null)];
  pump(2);
  fakePads=menuPad;
  pump(2);
  assert(state()==='fight','повторное нажатие Menu возвращает в бой');
  fakePads=[makePad(null)];
  pump(2);
  /* Клавиатура: тот же toggle через Backspace. */
  fire('keydown','Backspace'); pump(1); fire('keyup','Backspace'); pump(2);
  assert(state()==='menu','Backspace открывает меню из боя');
  fire('keydown','Backspace'); pump(1); fire('keyup','Backspace'); pump(2);
  assert(state()==='fight','повторный Backspace возвращает в бой');
  fire('keyup','Backspace');
}

console.log('== 8c. Плашка «ФАТАЛИТИ!» появляется после сцены ==');
{
  MK.Game.debugApi.spawn('sigrun','yumi',{dist:60});
  ({p1,p2}=fighters());pump(95);
  assert(MK.Game.debugApi.finish({}),'фаталити запускается');
  pump(40);
  assert(state()==='finish' && MK.Game.getUI().finishOverlay===null,
    'во время действия фаталити надписи нет');
  awaitState(()=>state()==='roundEnd',280);
  const ov=MK.Game.getUI().finishOverlay;
  assert(ov && ov.title==='ФАТАЛИТИ!' && !!ov.sub,
    'после конца сцены появляется итоговая плашка с названием');
  pump(100);
  assert(state()==='roundEnd' && MK.Game.getUI().finishOverlay===null,
    'плашка гаснет к концу раунда');
}

console.log('== Прокат Сигрюн с копьём ==');
{
  const start=(target,dist=212)=>{
    MK.Game.debugApi.spawn('sigrun',target,{dist});
    ({p1,p2}=fighters());pump(95);
  };
  const glide=dir=>{
    const forward=dir===1?'KeyD':'KeyA';
    press(forward);
    hold(forward);hold('KeyO');pump(1);release('KeyO');release(forward);
  };
  start('kenji');
  press('KeyO');
  assert(p1.currentAttack===p1.char.attacks.H,'одна верхняя нога даёт обычный хай-кик');
  start('kenji');
  p1.spearRecall={fixed:true,flying:false,x:p1.x-150,y:MK.GROUND,age:0,due:90};
  glide(1);
  assert(p1.currentAttack===p1.char.attacks.H,'пока копьё потеряно, команда даёт хай-кик');
  start('kenji');
  padTap({15:true});
  fakePads=[makePad({15:true,3:true})];pump(1);
  assert(p1.currentAttack===p1.char.attacks.spearGlide,'прокат работает с двойным тапом на геймпаде и △');
  fakePads=[];pump(1);
  for (const dir of [-1,1]) {
    start('robot');
    MK.Game.debugApi.place(212);
    p1.x=480-dir*106;p2.x=480+dir*106;
    p1.facing=dir;p2.facing=-dir;
    glide(dir);
    assert(p1.currentAttack===p1.char.attacks.spearGlide,'двойной тап и верхняя нога запускают прокат');
    awaitState(()=>p2.hitBy?.backFall,31);
    const contact=MK.Sprites.contactRect(p1);
    const origin=p2.x;
    assert(p2.health<p2.maxHealth && p2.airborne && !p2.launched &&
      dir*p2.vx>0 && contact?.edge &&
      dir*(contact.edge.bx-p1.x)>145 && Math.abs(p1.x-p2.x)>85,
      'дальний наконечник попадает и отбрасывает Бостона от Сигрюн');
    assert(particleTypes().has('vortex'),'на пути проката остаётся вихрь');
    awaitState(()=>!p2.airborne,70);
    assert(dir*(p2.x-origin)>110 && p2.state==='knockdown',
      'Бостон приземляется на спину вдали от точки удара');
  }
  for (const counter of ['HP','L']) {
    start('kenji',182);
    const padDown=makePad({13:true});
    padDown.index=1;
    fakePads=[makePad(null),padDown];pump(2);
    glide(1);
    pump(p1.currentAttack.startup+p1.currentAttack.active+2);
    assert(p2.health===p2.maxHealth && Math.abs(p2.x-p1.x)<61 &&
      p1.currentAttack===p1.char.attacks.spearGlide,'присед пропускает копьё, прокат доезжает до тела');
    assert(p2.startAttack(p2.char.attacks[counter]),'противник отвечает из приседа');
    awaitState(()=>p1.health<p1.maxHealth,20);
    assert(p1.health<p1.maxHealth && !p1.currentAttack &&
      (counter==='HP'?p1.launched:p1.hitBy.sweep),
      counter+' наказывает прокат до конца восстановления');
    fakePads=[];
  }
  start('robot');
  p2.health=5;
  glide(1);
  awaitState(()=>p2.isDead,30);
  assert(p2.airborne && p2.hitBy.backFall && state()==='fight',
    'при нокауте бой показывает отлёт');
  awaitState(()=>state()!=='fight',80);
  assert(!p2.airborne && p2.finishPose==='lie','после отлёта поверженный соперник остаётся на спине');
}

console.log('== 9. Исключения ==');
assert(frameErrors === 0, 'ни одного исключения за прогон (' + frameErrors + ')');
console.log('');
if (failures === 0) console.log('КОНТРАКТ БОЯ: ВСЕ ПРОВЕРКИ ПРОШЛИ');
else { console.log('ПРОВАЛЕНО: ' + failures); process.exitCode = 1; }
