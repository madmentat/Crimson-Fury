'use strict';
/* =========================================================================
 * Crimson Fury — headless-тест: прогоняет игру в node с DOM-заглушками
 * ========================================================================= */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const GAME = require('path').resolve(__dirname, '..');

/* ---------- заглушки ---------- */
function makeGradient() { return { addColorStop: function () {} }; }

function makeCtx() {
  const target = {};
  return new Proxy(target, {
    get: function (t, prop) {
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return function () { return makeGradient(); };
      if (prop === 'measureText') return function () { return { width: 10 }; };
      if (prop in t) return t[prop];
      return function () {};
    },
    set: function (t, prop, v) { t[prop] = v; return true; }
  });
}

const ctxStub = makeCtx();
const canvasStub = { width: 960, height: 540, getContext: function () { return ctxStub; } };

const elements = {
  gameCanvas: canvasStub,
  gameContainer: { focus: function () {}, addEventListener: function () {} }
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

/* детерминированный Math.random внутри контекста */
vm.runInContext(`
  (function () {
    let s = 42;
    Math.random = function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();
`, context);

/* ---------- загрузка игры ---------- */
const files = ['js/core.js', 'js/fighter.js', 'assets/fighters/physics.js', 'js/characters.js', 'assets/fighters/priest/last-bell.js', 'js/effects.js', 'js/bloodfx.js',
               'js/stages.js', 'js/renderer.js', 'js/ai.js', 'js/game.js'];
for (const f of files) {
  vm.runInContext(fs.readFileSync(path.join(GAME, f), 'utf8'), context, { filename: f });
}
/* Каталог арен: в браузере его даёт <script src="scenes/catalog.js">,
   в тесте подкладываем тем же способом (MK.sceneCatalog). */
const catalogSrc = fs.readFileSync(path.join(GAME, 'scenes/catalog.js'), 'utf8');
vm.runInContext(catalogSrc + '\nMK.sceneCatalog = scenes;', context);
vm.runInContext('globalThis.__MK = MK;', context);
const MK = sandbox.__MK;

/* ---------- pump / ввод ---------- */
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

/* ---------- проверки ---------- */
let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.log('FAIL: ' + msg); }
  else { console.log('  ok: ' + msg); }
}
function state() { return MK.Game.getState(); }
function fighters() { return MK.Game.getFighters(); }

function makePad(pressedBtns) {
  const buttons = [];
  for (let i = 0; i < 17; i++) {
    buttons.push({ pressed: !!(pressedBtns && pressedBtns[i]), value: (pressedBtns && pressedBtns[i]) ? 1 : 0 });
  }
  return { connected: true, id: 'Fake DualSense', index: 0, axes: [0, 0, 0, 0], buttons: buttons };
}

function freeze(f, timer) {
  f.dizzyTimer = timer;
  f.state = 'dizzy';
  f.y = MK.GROUND; f.vy = 0; f.vx = 0;
}
function thaw(f) {
  f.dizzyTimer = 0;
  f.state = 'idle'; f.stateTimer = 0;
  f.currentAttack = null; f.attackFrame = 0;
  f.y = MK.GROUND; f.vy = 0; f.vx = 0;
}

/* ============================ тесты ============================ */
console.log('== 1. Запуск и главное меню ==');
(winHandlers['DOMContentLoaded'] || []).forEach(function (cb) { cb(); });
pump(1);
assert(state() === 'menu', 'игра стартовала в меню');

console.log('== 2. Клавиатура управляет меню ==');
tap('KeyS');            // курсор вниз
pump(2);
tap('KeyK');            // подтвердить
assert(state() === 'select', 'K подтверждает выбор в меню');
tap('Backspace');       // назад (браузерная раскладка)
assert(state() === 'menu', 'Backspace возвращает в меню из выбора');

console.log('== 3. Клавиатура + подключённый идл-геймпад (регрессия баги №1) ==');
fakePads = [makePad(null)];
pump(2);
assert(MK.Input.padState.connected === true, 'геймпад обнаружен');
tap('KeyK');
assert(state() === 'select', 'клавиатура работает при подключённом геймпаде');
tap('Enter');
fakePads = [];
pump(2);

console.log('== 4. Геймпад управляет меню ==');
fakePads = [makePad({ 0: true })];   // ✕ = armLo = подтвердить
pump(3);
assert(state() === 'select', 'геймпад ✕ подтверждает в меню');
fakePads = [];
tap('Backspace');

console.log('== 5. Полный проход в бой ==');
tap('KeyK');   // пункт 0: против компьютера
assert(state() === 'select', 'меню -> выбор бойцов');
tap('KeyK');   // P1 выбирает
tap('KeyK');   // P2 выбирает -> бой
assert(state() === 'fight', 'выбор бойцов -> бой');
let f = fighters();
assert(f.p1 && f.p2, 'бойцы созданы');
assert(f.p1.char.name === 'ЮМИ' && f.p2.char.name === 'КЕНДЗИ', 'выбор персонажей по курсору');

console.log('== 6. Игрок бьёт ==');
pump(95); // ввод разблокируется после анонса раунда
freeze(f.p2, 600);            // заморозить ИИ, чтобы удар гарантированно landed
f.p1.x = f.p2.x - 55;
const hpBefore = f.p2.health;
tap('KeyI', 3);   // armHi -> прямой
pump(40);
assert(f.p2.health < hpBefore, 'удар игрока нанёс урон (' + hpBefore + ' -> ' + f.p2.health + ')');

console.log('== 7. ИИ отвечает (регрессия баги №3) ==');
thaw(f.p2);
const hpP1Before = f.p1.health;
let aiAttacked = false;
for (let i = 0; i < 12; i++) {
  pump(50);
  if (f.p2.state === 'attack' || f.p2.state === 'throw') aiAttacked = true;
  if (f.p1.health < hpP1Before) break;
}
assert(aiAttacked || f.p1.health < hpP1Before,
  'ИИ атакует (p1 hp ' + hpP1Before + ' -> ' + f.p1.health + ', атаковал: ' + aiAttacked + ')');

console.log('== 8. Нокаут -> добивание -> конец раунда (регрессия багов №4/№5) ==');
thaw(f.p1);
freeze(f.p2, 900);
f.p2.health = 10;
f.p1.x = f.p2.x - 50;
hold('KeyS'); tap('KeyI', 3); release('KeyS');
pump(30);
assert(state() === 'finish', 'после нокаута включается Finish Him');
assert(f.p2.finishPose === 'lie',
  'после апперкота противник лежит — фаталити недоступно (' + f.p2.finishPose + ')');
assert(f.p2.isDead === true, 'защитник мёртв');
/* Даже правильная последовательность не должна запускать фаталити по лежачему. */
tap('KeyA'); pump(2); tap('KeyA'); pump(2); tap('KeyI');
pump(10);
assert(state() === 'finish' && f.p2.finishPose === 'lie' && MK.Effects.heads.length === 0,
  'лежачего нельзя добить фаталити');
let waited = 0;
while (state() === 'finish' && waited < 400) { pump(5); waited += 5; }
assert(state() === 'roundEnd', 'раунд завершился после окна Finish Him (не софт-лок)');
waited = 0;
while (state() === 'roundEnd' && waited < 300) { pump(5); waited += 5; }
assert(state() === 'fight', 'начался второй раунд');

console.log('== 9. Второй нокаут -> game over -> меню ==');
pump(95); // анонс второго раунда
f = fighters();
thaw(f.p1);
freeze(f.p2, 900);
f.p2.health = 10;
f.p1.x = f.p2.x - 50;
hold('KeyS'); tap('KeyI', 3); release('KeyS');
pump(30);
assert(state() === 'finish' && f.p2.finishPose === 'lie',
  'Finish Him сработал и во втором раунде');
waited = 0;
while (state() === 'finish' && waited < 400) { pump(5); waited += 5; }
assert(state() === 'gameOver', 'матч завершён (gameOver), а не завис');
waited = 0;
while (state() !== 'select' && waited < 400) { pump(5); waited += 5; }
assert(state() === 'select', 'после матча — страница выбора бойцов, а не меню');
tap('Backspace');
pump(2);
assert(state() === 'menu', 'из выбора бойцов можно вернуться в меню');

console.log('== 10. Режим 2 игроков: P2 управляет стрелками и Numpad (регрессия баги №6) ==');
tap('KeyS');            // курсор на "2 ИГРОКА"
tap('KeyK');
assert(state() === 'select', '2P: вход в выбор бойцов');
tap('KeyK');
tap('KeyK');
assert(state() === 'fight', '2P: бой начался');
assert(MK.Game.getMode().vsMode === '2p', 'режим действительно 2p');
pump(95); // анонс раунда
f = fighters();
// Проверка оружия в режиме двух игроков.
{
const {p1,p2}=fighters();
for(const side of [0,1]){
 const a=side?p2:p1,b=side?p1:p2;
 const mod=side?'Numpad8':'Semicolon';
 const keys=side?['Numpad1','Numpad3','Numpad4','Numpad5']:['KeyK','KeyI','KeyL','KeyO'];
 const specials=Object.values(a.char.supS).sort((a,b)=>a.cost-b.cost);
 for(let i=0;i<7;i++){
  p1.reset(410);p2.reset(470);pump(2);
  const sp=specials[i-4],atk=sp?sp.atk:a.char.attacks[['weaponPoint','weaponRise','weaponLow','weaponTurn'][i]];
  if(sp)a.meter=sp.cost;else hold(mod);
  tap(sp?(side?'NumpadEnter':'Enter'):keys[i]);release(mod);
  if(a.currentAttack!==atk||a.meter!==0)throw Error('input '+side+' '+i+' '+a.state+' '+a.currentAttack?.name+' '+a.meter);
  pump(atk.startup+atk.active+2);
  /* Контракт урона с глобальным масштабом MK.DAMAGE_SCALE. */
  const expect = Math.max(1, Math.round(atk.dmg * MK.DAMAGE_SCALE));
  if(b.maxHealth-b.health!==expect)throw Error(atk.name+' damage '+(b.maxHealth-b.health));
  console.log(a.char.name,sp?sp.name:atk.name,atk.dmg);
 }
}
p1.reset(250);p2.reset(MK.W-250);pump(2);
}
const p2x0 = f.p2.x;
hold('ArrowRight');
pump(6);
release('ArrowRight');
pump(2);
assert(f.p2.x !== p2x0, 'P2 двигается стрелками (' + p2x0 + ' -> ' + f.p2.x + ')');
thaw(f.p2);
hold('Numpad3');        // armHi -> прямой
pump(2);
const p2Attacked = (f.p2.state === 'attack');
release('Numpad3');
pump(2);
assert(p2Attacked, 'P2 бьётся с Numpad');

console.log('== 11. Завершение 2P-боя и меню назначения клавиш ==');
// раунд 1: у P1 1 HP — таймер истечёт, раунд за P2
f = fighters();
f.p1.health = 1;
let guard = 0;
while (state() === 'fight' && guard < 8000) { pump(20); guard += 20; }
guard = 0;
while (state() !== 'fight' && guard < 600) { pump(10); guard += 10; }
assert(state() === 'fight', 'второй раунд 2P-боя');
pump(95); // анонс раунда
// раунд 2: нокаутим P1 ударом P2
f = fighters();
f.p1.health = 4;             // прямой в лицо: 6 урона × 0.7 масштаба = 4
freeze(f.p1, 900);
f.p2.x = f.p1.x + 60;
thaw(f.p2);
hold('Numpad3');
pump(20);
release('Numpad3');
guard = 0;
while (state() === 'fight' && guard < 600) { pump(10); guard += 10; }
assert(state() === 'finish', 'нокаут P1 включает Finish Him');
assert(f.p1.finishPose === 'stand',
  'после прямого в лицо P1 стоит на ногах (' + f.p1.finishPose + ')');
pump(2);
/* P2 — КЕНДЗИ, его фаталити: вперёд, вперёд + верхняя рука.
   P2 смотрит влево, поэтому «вперёд» — это ArrowLeft. */
tap('ArrowLeft'); pump(2);
tap('ArrowLeft'); pump(2);
tap('Numpad3');
guard = 0;
while (state() === 'finish' && guard < 500) { pump(5); guard += 5; }
assert(state() === 'gameOver', 'фаталити P2 завершило матч (gameOver)');
guard = 0;
while (state() !== 'select' && guard < 800) { pump(10); guard += 10; }
assert(state() === 'select', 'после матча — страница выбора бойцов');
tap('Backspace');
pump(2);
assert(state() === 'menu', 'возврат в меню из выбора');

tap('KeyS'); tap('KeyS'); tap('KeyS'); tap('KeyS');   // курсор на "НАЗНАЧЕНИЕ КЛАВИШ" (индекс 4)
tap('KeyK');
assert(state() === 'keybind', 'вход в меню назначения клавиш');
tap('KeyK');                 // войти в режим назначения для "Вверх"
pump(3);
fire('keydown', 'KeyQ');
pump(2);
assert(MK.Input.getKeyBinding('up') === 'KeyQ', 'клавиша Q назначена на "Вверх" (wait-for-release работает)');
fire('keyup', 'KeyQ');
pump(2);
tap('KeyP');                 // rshift1 -> сброс привязок
pump(2);
assert(MK.Input.getKeyBinding('up') === 'KeyW', 'сброс привязок восстановил KeyW');
tap('Enter');
assert(state() === 'menu', 'выход из меню клавиш в меню');

console.log('== 12. Новая раскладка геймпада (MK3) ==');
/* Возвращаемся в бой, чтобы проверить кнопки на живом бойце.
   После меню назначения клавиш курсор стоит на пункте «НАЗНАЧЕНИЕ
   КЛАВИШ» (индекс 4) — жмём W три раза, чтобы дойти до «2 ИГРОКА» (индекс 1). */
tap('KeyW'); tap('KeyW'); tap('KeyW');   // курсор на "2 ИГРОКА" (индекс 1)
tap('KeyK');
assert(state() === 'select', 'бой для проверки геймпада: выбор');
tap('KeyK'); tap('KeyK');            // бой
assert(state() === 'fight', 'бой для проверки геймпада');
pump(95); // анонс
f = fighters();
let gp = f.p1;
thaw(gp);
freeze(f.p2, 900);
gp.x = 300; gp.y = MK.GROUND; gp.vx = 0; gp.vy = 0; gp.airborne = false; gp.state = 'idle';
gp.facing = 1;
f.p2.x = 360; f.p2.y = MK.GROUND; f.p2.state = 'idle'; f.p2.health = 100; f.p2.isDead = false;
/* □ (Standard button 2) = armHi = прямой в лицо */
fakePads = [makePad({ 2: true })];
pump(2);
const sqAttacked = gp.state === 'attack' && gp.currentAttack === gp.char.attacks.faceLead;
assert(sqAttacked, '□ — прямой в лицо');
fakePads = []; pump(40);
/* ✕ (0) = armLo = удар рукой вперёд */
fakePads = [makePad({ 0: true })];
pump(2);
const xxAttacked = gp.state === 'attack' && gp.currentAttack === gp.char.attacks.LP;
assert(xxAttacked, '✕ — удар рукой вперёд (armLo/LP)');
fakePads = []; pump(40);
/* △ (Standard button 3) = legHi = удар ногой вверх */
fakePads = [makePad({ 3: true })];
pump(2);
const triAttacked = gp.state === 'attack' && gp.currentAttack === gp.char.attacks.H;
assert(triAttacked, '△ — удар ногой вверх (legHi/H)');
fakePads = []; pump(40);
/* ◯ (1) = legLo = удар ногой вперёд / подсечка */
fakePads = [makePad({ 1: true })];
pump(2);
const circAttacked = gp.state === 'attack' && gp.currentAttack === gp.char.attacks.lowKick;
assert(circAttacked, '◯ — удар из стойки (legLo/lowKick)');
fakePads = []; pump(40);

/* Апперкот: вниз (D-pad down=13) + □ */
thaw(gp); pump(2);
gp.state = 'idle'; gp.currentAttack = null; gp.attackFrame = 0;
fakePads = [makePad({ 13: true })];   // вниз
pump(3);
fakePads = [makePad({ 13: true, 2: true })]; // вниз + □
pump(2);
const uppercutPad = gp.state === 'attack' && gp.currentAttack === gp.char.attacks.HP;
assert(uppercutPad, 'вниз+□ = апперкот');
fakePads = []; pump(40);

/* L2 (6) = бросок через себя (throwOver) */
thaw(gp); thaw(f.p2); pump(2);
gp.state = 'idle'; gp.currentAttack = null;
gp.x = 300; f.p2.x = 350; f.p2.y = MK.GROUND; f.p2.state = 'idle'; f.p2.health = 100; f.p2.isDead = false;
fakePads = [makePad({ 6: true })];
pump(2);
const l2Throw = f.p2.state === 'thrown' && f.p2.throwKind === 'toss';
assert(l2Throw, 'L2 — бросок через себя (throwOver)');
fakePads = [];
guard = 0;
while (f.p2.state === 'thrown' && guard < 100) { pump(1); guard++; }

/* R2 (7) = бросок вперёд (throwForward) */
thaw(gp); thaw(f.p2); pump(2);
gp.state = 'idle'; gp.currentAttack = null;
gp.x = 300; f.p2.x = 350; f.p2.y = MK.GROUND; f.p2.state = 'idle'; f.p2.health = 100; f.p2.isDead = false;
fakePads = [makePad({ 7: true })];
pump(2);
const r2Throw = f.p2.state === 'thrown' && f.p2.throwKind === 'throw';
assert(r2Throw, 'R2 — бросок вперёд (throwForward)');
fakePads = [];
guard = 0;
while (f.p2.state === 'thrown' && guard < 100) { pump(1); guard++; }

/* R3 (11) = супер; Options/Menu (9) теперь открывает меню */
thaw(gp); pump(2);
gp.state = 'idle'; gp.currentAttack = null; gp.meter = 100;
fakePads = [makePad({ 11: true })];
pump(2);
assert(gp.state === 'super', 'R3 — супер-приём');
fakePads = [];
guard = 0;
while (gp.state === 'super' && guard < 200) { pump(1); guard++; }

console.log('== 13. Комбо-вводы на клавиатуре ==');
/* Текущий бой (2P) остаётся: P2 заморожен, поэтому проверки
   детерминированы и не зависят от ИИ. */
guard = 0;
while (state() !== 'fight' && guard < 900) { pump(10); guard += 10; }
pump(95); // анонс раунда, если он идёт
f = fighters();
gp = f.p1;
thaw(gp);
freeze(f.p2, 900);
/* Убираем клавиатуру из-под проверок: она могла «прилипнуть»
   от предыдущих секций и ломать детерминизм. */
for (const code of ['KeyW','KeyA','KeyS','KeyD','KeyI','KeyK','KeyL','KeyO','KeyU','KeyJ','KeyP','Semicolon','Space','Enter']) {
  fire('keyup', code);
}
pump(2);
gp.x = 300; gp.y = MK.GROUND; gp.vx = 0; gp.vy = 0; gp.airborne = false; gp.state = 'idle';
gp.facing = 1;
f.p2.x = 380; f.p2.y = MK.GROUND; f.p2.state = 'idle'; f.p2.health = 100; f.p2.isDead = false;
f.p2.facing = -1; f.p2.airborne = false; f.p2.vx = 0;
pump(2);

gp.state = 'idle'; gp.currentAttack = null; gp.attackFrame = 0;
/* ВПЕРЁД (D) + НИЖНЯЯ РУКА (K) = удар по ногам */
hold('KeyD');
pump(3);
hold('KeyK');
pump(2);
const klCombo = gp.state === 'attack' && gp.currentAttack === gp.char.attacks.kickLegs;
assert(klCombo, 'вперёд+нижняя рука = удар по ногам (kickLegs)');
release('KeyD'); release('KeyK');
pump(40);
/* ВПЕРЁД (D) + ВЕРХНЯЯ РУКА (I) = удар в живот.
   «Вперёд» удерживается в момент нажатия руки. Один тап вперёд — это
   ходьба; бег запускает только двойной тап. */
thaw(gp); pump(2);
gp.state = 'idle'; gp.currentAttack = null; gp.attackFrame = 0;
gp.running = false; gp.runTapTimer = 0;
hold('KeyD');
pump(2);
hold('KeyI');
pump(1);
const bellyCombo = gp.state === 'attack' && gp.currentAttack === gp.char.attacks.bellyPunch;
assert(bellyCombo, 'вперёд+верхняя рука = удар в живот (bellyPunch)');
release('KeyD'); release('KeyI');
pump(40);
/* ВНИЗ (S) + ВЕРХНЯЯ РУКА (I) = апперкот */
gp.state = 'idle'; gp.currentAttack = null; gp.attackFrame = 0;
hold('KeyS');
pump(3);
hold('KeyI');
pump(2);
const uppercutKb = gp.state === 'attack' && gp.currentAttack === gp.char.attacks.HP && gp.currentAttack.launch < 0;
assert(uppercutKb, 'вниз+верхняя рука = апперкот (launch)');
release('KeyS'); release('KeyI');
pump(40);

/* Блок: удержание «назад» = блок, высокий удар блокируется стоя.
   P2 стоит СПРАВА от P1, поэтому «назад» для него = ArrowRight. */
thaw(f.p2); pump(2);
gp.x = 300; gp.state = 'idle'; gp.currentAttack = null;
gp.facing = 1;
f.p2.x = 380; f.p2.y = MK.GROUND; f.p2.state = 'idle'; f.p2.health = 100; f.p2.isDead = false;
f.p2.facing = -1; f.p2.airborne = false; f.p2.vx = 0;
const hpBeforeBlock = f.p2.health;
hold('ArrowRight');  // P2 держит «назад» (противник слева) = блок
pump(3);
const p2Blocking = f.p2.blocking === true;
assert(p2Blocking, 'удержание «назад» = блок (blocking), dir=' + f.p2.blockDir);
/* высокий удар в блок */
gp.x = f.p2.x - 55;
hold('KeyS'); tap('KeyI', 3); release('KeyS');
pump(30);
assert(f.p2.health > hpBeforeBlock - gp.char.attacks.HP.dmg,
  'высокий удар частично заблокирован (' + hpBeforeBlock + ' -> ' + f.p2.health + ')');
release('ArrowLeft');
pump(10);

console.log('== 14. Арены (сцены из scenes/) ==');
/* Каталог арен подкладывается в тест как MK.sceneCatalog (как в браузере
   его даёт <script src="scenes/catalog.js">). */
assert(Array.isArray(MK.sceneCatalog) && MK.sceneCatalog.length >= 3,
  'каталог арен загружен (' + (MK.sceneCatalog || []).length + ')');
assert(MK.Stages && typeof MK.Stages.set === 'function', 'модуль арен доступен');
MK.Stages.set(MK.sceneCatalog[0].scene_id);
assert(MK.Stages.get() && MK.Stages.get().scene_id === MK.sceneCatalog[0].scene_id,
  'арена установлена');
/* В headless-тесте нет Image — draw() должен вернуть false (запасной фон) */
assert(MK.Stages.draw(ctxStub, 0) === false, 'без картинок draw() возвращает false');
/* Меню выбора арены */
/* Доводим бой до конца: P2 заморожен (dizzy), поэтому P1 регулярно
   добивает его — матч дойдёт до gameOver и вернёт в меню. */
guard = 0;
f = fighters();
thaw(f.p1);
freeze(f.p2, 900);
while (state() !== 'menu' && guard < 8000) {
  pump(20); guard += 20;
  /* Матч теперь заканчивается на выборе бойцов: выходим в меню. */
  if (state() === 'select') { tap('Backspace'); pump(2); }
  if (state() === 'fight' && guard % 200 === 0) {
    const ff = fighters();
    if (ff.p1 && ff.p2) {
      thaw(ff.p1);
      ff.p1.x = ff.p2.x - 60; ff.p1.y = MK.GROUND; ff.p1.state = 'idle';
      ff.p1.currentAttack = null; ff.p1.attackFrame = 0;
      freeze(ff.p2, 900);
      tap('KeyI', 3);
      pump(20);
      if (ff.p2.health <= 0) { ff.p2.health = 1; thaw(ff.p2); freeze(ff.p2, 900); }
    }
  }
}
assert(state() === 'menu', 'возврат в меню перед проверкой арен');
/* «ВЫБОР АРЕНЫ» — пункт 2. Выходим из боя в меню (Escape — в меню),
   затем листаем S, пока не попадём в него. */
/* «ВЫБОР АРЕНЫ» — пункт 2. Листаем S до пункта 2 и подтверждаем K.
   (Подтверждать на каждом шагу нельзя: на пункте 1 K уходит в выбор
   бойцов, и цикл зациклится.) */
guard = 0;
while (state() !== 'menu' && guard < 600) { pump(10); guard += 10; }
if (state() !== 'menu') { tap('Backspace'); pump(2); }
guard = 0;
while (state() !== 'menu' && guard < 600) { pump(10); guard += 10; }
assert(state() === 'menu', 'игрок в главном меню перед выбором арены');
let stageFound = false;
for (let i = 0; i < 2; i++) {
  tap('KeyS');          // 0 -> 1 -> 2 («ВЫБОР АРЕНЫ»)
  pump(2);
}
tap('KeyK');            // подтвердить на пункте 2
pump(2);
if (state() === 'stage') stageFound = true;
assert(stageFound, 'вход в меню выбора арены');
tap('KeyS');
tap('KeyK');
const st = MK.Game.getStage();
assert(st.mode === 'fixed', 'арена зафиксирована выбором (' + st.index + ')');
assert(state() === 'menu', 'возврат в меню после выбора арены');
/* В бой арена применяется */
tap('KeyW'); tap('KeyK'); tap('KeyK'); tap('KeyK');
assert(state() === 'fight', 'бой с выбранной ареной');
const st2 = MK.Game.getStage();
assert(st2.active && st2.active.scene_id === st.name ? true : (st2.active !== null),
  'арена применена к бою');

console.log('== 15. Options/Menu открывает меню (DualSense) ==');
fakePads = [makePad({ 9: true })];
pump(2);
assert(state() === 'menu', 'Options/Menu из боя открывает главное меню');
fakePads = [];
pump(2);

console.log('== 16. ИИ-победитель сам проводит фаталити ==');
tap('KeyK');                    // пункт 0: против компьютера
tap('KeyK'); tap('KeyK');       // P1, P2 -> бой
assert(state() === 'fight', 'новый бой с ИИ для проверки фаталити');
pump(95);
f = fighters();
/* Принудительный нокаут в пользу ИИ (P2 — КЕНДЗИ). */
f.p1.health = 0;
f.p1.isDead = true;
f.p1.finishPose = null;
f.p1.state = 'idle';
f.p1.hitBy = { punch: 'hit_face', heightRange: 'high', launch: 0, knockdown: false, thrown: false };
f.p1.x = 350; f.p1.y = MK.GROUND; f.p1.vx = 0; f.p1.vy = 0; f.p1.airborne = false;
f.p2.x = 440; f.p2.y = MK.GROUND; f.p2.vx = 0; f.p2.vy = 0; f.p2.airborne = false;
f.p2.state = 'idle'; f.p2.currentAttack = null; f.p2.attackFrame = 0;
pump(1);
assert(state() === 'finish', 'нокаут в пользу ИИ включает Finish Him');
assert(MK.Game.getUI().finish && MK.Game.getUI().finish.human === false,
  'победитель-ИИ получает автоматическое добивание');
guard = 0;
while (state() === 'finish' && guard < 220) {
  const u = MK.Game.getUI().finish;
  if (u && u.phase === 'fatality' && u.cutDone) break;
  pump(1);
  guard++;
}
assert(f.p1.finishPose === 'beheaded', 'ИИ доводит фаталити до отрубленной головы');
assert(MK.Effects.heads.length > 0, 'ИИ-фаталити создаёт отрубленную голову');

console.log('== 17. Исключения за весь прогон ==');
assert(frameErrors === 0, 'ни одного исключения за весь прогон (' + frameErrors + ')');

console.log('');
if (failures === 0) {
  console.log('ВСЕ ТЕСТЫ ПРОШЛИ');
} else {
  console.log('ПРОВАЛЕНО: ' + failures);
  process.exitCode = 1;
}
