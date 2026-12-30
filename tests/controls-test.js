'use strict';
/* =========================================================================
 * Crimson Fury — тест нового управления и боевых механик:
 *   DualSense-меню, ходьба/бег/стамина, подкат, апперкот, подсечка,
 *   оружие, серии ударов с бонусом, комбо-брейкер, супер L1+R1/R3,
 *   оба броска.
 * ========================================================================= */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const GAME = require('path').resolve(__dirname, '..');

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
    let s = 20261226;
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

/* ---------- управление кадрами/вводом ---------- */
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
    buttons.push({
      pressed: !!(pressedBtns && pressedBtns[i]),
      value: (pressedBtns && pressedBtns[i]) ? 1 : 0
    });
  }
  return {
    connected: true, id: 'Fake DualSense', index: 0,
    axes: axes || [0, 0, 0, 0], buttons: buttons
  };
}
/* Нажать и отпустить кнопки/стик, оставив геймпад подключённым. */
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

const P1_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyK', 'KeyI', 'KeyL', 'KeyO',
  'KeyP', 'KeyU', 'KeyJ', 'Semicolon', 'KeyR', 'Space', 'Enter', 'KeyV'];
function clearKeys() {
  for (const code of P1_KEYS) release(code);
  pump(2);
}
function ready(distance) {
  clearKeys();
  const f = fighters();
  f.p1.reset(300);
  f.p2.reset(300 + (distance || 60));
  pump(2);
  return f;
}
function awaitState(pred, maxFrames) {
  let n = 0;
  while (!pred() && n < (maxFrames || 80)) { pump(1); n++; }
  return n;
}

/* ============================ 1. DualSense-меню ============================ */
console.log('== 1. DualSense: D-pad/стик, ✕ подтвердить, ◯ назад ==');
(winHandlers['DOMContentLoaded'] || []).forEach(function (cb) { cb(); });
pump(1);
assert(state() === 'menu', 'игра стартовала в меню');

padTap({ 13: true });          // D-pad вниз: AI -> 2 ИГРОКА
padTap({ 0: true });           // ✕
assert(state() === 'select', 'D-pad + ✕ открывает выбор бойцов');
padTap({ 1: true });           // ◯
assert(state() === 'menu', '◯ возвращает из выбора бойцов в меню');

padTap({}, [0, 1, 0, 0]);      // левый стик вниз
padTap({ 0: true });
assert(state() === 'select', 'левый стик + ✕ тоже открывает выбор бойцов');
padTap({ 1: true });
assert(state() === 'menu', '◯ снова возвращает в меню');

/* Ещё раз открываем 2P и проверяем пошаговый возврат выбора P2 -> P1 -> меню. */
padTap({ 13: true });
padTap({ 0: true });
assert(state() === 'select', '2P: выбор бойцов открыт');
padTap({ 0: true });           // подтвердить P1
padTap({ 1: true });           // ◯ — не выходить из меню, вернуться к P1
assert(state() === 'select', '◯ на шаге выбора P2 возвращает к выбору P1');
padTap({ 1: true });
assert(state() === 'menu', 'повторный ◯ выходит в главное меню');

/* Выбор арены: 2 вниз от AI. */
padTap({ 13: true });
padTap({ 13: true });
padTap({ 0: true });
assert(state() === 'stage', 'D-pad + ✕ открывает выбор арены');
padTap({ 1: true });
assert(state() === 'menu', '◯ возвращает из выбора арены');

/* Назначение клавиш: два пункта после арены (Настройки, затем Keybind). */
padTap({ 13: true });
padTap({ 13: true });
padTap({ 0: true });
assert(state() === 'keybind', 'D-pad + ✕ открывает назначение клавиш');
padTap({ 1: true });
assert(state() === 'menu', '◯ возвращает из назначения клавиш');

/* 2 игрока через меню, подтверждение клавиатурой (этот режим нужен для
   детерминированных тестов боя без ИИ). */
padTap({ 12: true });          // вверх: Keybind -> Настройки
padTap({ 12: true });          // вверх: Настройки -> Арена
padTap({ 12: true });          // вверх: Арена -> 2 ИГРОКА
padTap({ 0: true });
assert(state() === 'select', 'Меню: 2 игрока выбран');
fakePads = [];
pump(2);
tap('KeyK');                 // P1
tap('KeyK');                 // P2
assert(state() === 'fight', 'выбор бойцов -> бой');
pump(95);

let f = fighters();
assert(f.p1 && f.p2, 'бойцы созданы');

/* ============================ 2. Ходьба, бег, стамина ============================ */
console.log('== 2. Ходьба/бег и стамина ==');
f = ready(420);
let x0 = f.p1.x;
hold('KeyD');
pump(8);
assert(f.p1.state === 'walk', 'удержание «вперёд» = ходьба (' + f.p1.state + ')');
assert(!f.p1.running, 'удержание «вперёд» НЕ запускает бег само по себе');
assert(f.p1.x - x0 > MK.WALK_SPEED * 4, 'ходьба двигает бойца');
release('KeyD');
pump(20);              // даём окну двойного тапа истечь после одиночного удержания

const staminaBeforeRun = f.p1.stamina;
tap('KeyD', 1);              // первый тап
hold('KeyD');                // второй тап удерживаем
pump(8);
assert(f.p1.running === true && f.p1.state === 'run', 'двойной тап вперёд = бег');
assert(f.p1.stamina < staminaBeforeRun, 'бег расходует стамину (' + staminaBeforeRun + ' -> ' + f.p1.stamina + ')');
release('KeyD');
pump(2);
assert(f.p1.running === false, 'отпускание направления останавливает бег');

/* Даже при полной стамине рывок ограничен RUN_MAX_FRAMES. */
f = ready(600);
f.p1.reset(100);
f.p2.reset(900);
pump(2);
tap('KeyD', 1);
hold('KeyD');
pump(MK.RUN_MAX_FRAMES + 6);
assert(f.p1.running === false, 'рывок ограничен по длительности (' + MK.RUN_MAX_FRAMES + ' кадров)');
release('KeyD');
pump(2);

/* Стамина заканчивается — бег прекращается. */
f.p1.reset(100);
f.p2.reset(800);
f.p1.stamina = MK.RUN_MIN_STAMINA + 3;
f.p1.staminaRegenDelay = 0;
pump(2);
tap('KeyD', 1);
hold('KeyD');
pump(30);
assert(f.p1.stamina === 0, 'бег опустошил стамину (' + f.p1.stamina + ')');
assert(f.p1.running === false, 'пустая стамина останавливает бег');
release('KeyD');
const stAfterRun = f.p1.stamina;
pump(70);
assert(f.p1.stamina > stAfterRun, 'стамина восстанавливается после задержки (' + f.p1.stamina + ')');

/* ============================ 3. Подсечка, апперкот, подкат ============================ */
console.log('== 3. Апперкот, подсечка, подкат ==');
for (const distance of [55,220]) {
  const {p1,p2}=ready(distance), hp=p2.health;
  for(const id of ['faceLead','faceRear','faceLead']){
    fire('keydown','KeyI'); pump(1); fire('keyup','KeyI');
    awaitState(()=>p1.currentAttack===p1.char.attacks[id],12);
    assert(p1.currentAttack===p1.char.attacks[id],id+' на дистанции '+distance);
    pump(2);
  }
  pump(18);
  assert(!p2.airborne && (distance===55 ? p2.health<hp : p2.health===hp),'прямые без подброса '+distance);
}
{
  const {p1,p2}=ready(55);
  const a=p1.char.attacks.faceLead;
  p1.startAttack(a);p1.attackFrame=a.startup;
  p2.state='crouch';
  assert(!MK.overlap(p1.attackRect(),p2.bodyRect()),'приседание под прямым');
}
// Одна последовательность рук при смене уровня, даже без попадания.
// На близкой дистанции после четырёх попаданий включается MK3-лимит,
// поэтому длинную серию из шести замахов проверяем на дальней.
for(const distance of [220]){
 const {p1,p2}=ready(distance);
 for(const [code,id,lead,image] of [
   ['KeyK','LP',true,'body_lead'],['KeyK','LP',false,'body_jab'],
   ['KeyI','faceLead',true,'eye_lead'],['KeyK','LP',false,'body_jab'],
   ['KeyI','faceLead',true,'eye_lead'],['KeyI','faceRear',false,'eye_rear']
 ]){
   fire('keydown',code); pump(1); fire('keyup',code);
   const atk=p1.char.attacks[id];
   awaitState(()=>p1.currentAttack===atk && p1.lastLead===lead,14);
   assert(p1.currentAttack===atk && p1.lastLead===lead,'смена руки '+image+' '+distance);
   const data=MK.localSprites.characters[MK.localSprites.bindings[p1.char.id]];
   const pose=MK.Sprites.select({...p1,attackFrame:atk.startup},data,0);
   assert(pose.image===image,'кадр '+image);
   pump(2);
 }
 pump(36);
 assert(!p1.punchWindow,'серия завершена');
}
/* Апперкот: поднимает противника. */
f = ready(55);
let beforeHp = f.p2.health;
fire('keydown','KeyS'); tap('KeyI', 2); fire('keyup','KeyS');
let guard = awaitState(function () { return f.p2.health !== beforeHp; }, 30);
assert(f.p2.health < beforeHp, 'апперкот попадает (' + beforeHp + ' -> ' + f.p2.health + ')');
assert(f.p2.airborne === true && f.p2.launched === true, 'апперкот подбрасывает цель (juggle)');

for(const [dir,button,id] of [['','KeyL','lowKick'],['KeyD','KeyL','driveKick'],['KeyS','KeyL','crouchKick'],['KeyA','KeyO','K'],['','KeyO','H']]){
  f=ready(55);
  const oldHp=f.p2.health;
  if(dir)hold(dir);
  tap(button,2);
  if(dir)release(dir);
  const a=f.p1.char.attacks[id];
  assert(f.p1.currentAttack===a,'команда '+id);
  if(a.standingKick)assert(f.p1.bodyRect().h===f.p1.char.bodyH,'лоу-кик из стойки');
  awaitState(()=>f.p2.health<oldHp,24);
  assert(f.p2.health<oldHp && f.p2.state!=='knockdown','попадание '+id);
}
/* Подсечка: сбивает с ног. */
f = ready(55);
beforeHp = f.p2.health;
hold('KeyA'); tap('KeyL', 2); release('KeyA');
guard = awaitState(function () { return f.p2.health !== beforeHp; }, 30);
assert(f.p2.health < beforeHp, 'подсечка попадает');
assert(f.p2.state === 'knockdown', 'подсечка сбивает с ног (' + f.p2.state + ')');

/* Подкат: назад + вниз + нога вперёд. */
f = ready(70);
beforeHp = f.p2.health;
hold('KeyS');
hold('KeyA');
pump(2);
hold('KeyL');
pump(2);
assert(f.p1.state === 'attack' && f.p1.currentAttack === f.p1.char.attacks.slide,
  'назад+вниз+L = подкат');
assert(f.p1.char.attacks.slide.knockdown === true, 'подкат сбивает с ног');
release('KeyL');
guard = awaitState(function () { return f.p2.health !== beforeHp; }, 40);
assert(f.p2.health < beforeHp, 'подкат попадает (' + beforeHp + ' -> ' + f.p2.health + ')');
assert(f.p2.state === 'knockdown', 'цель подката лежит (' + f.p2.state + ')');
release('KeyA');
release('KeyS');
pump(3);
const skin = MK.localSprites.bindings[f.p1.char.id];
assert(MK.localSprites.characters[skin].attacks.slide === 'dropkick',
  'подкат использует анимацию dropkick');

/* ============================ 4. Оружие на DualSense ============================ */
console.log('== 4. Удары оружием (L1 + атака) ==');
f = ready(65);
fakePads = [makePad({ 4: true, 2: true })]; // L1 + □ (Standard button 2)
pump(2);
assert(f.p1.state === 'attack' && f.p1.currentAttack === f.p1.char.attacks.weaponRise,
  'L1+□ = восходящий удар оружием');
assert(f.p1.char.attacks.weaponRise.weapon === true, 'у удара стоит флаг weapon');
fakePads = [];
pump(2);

/* R1 — средний удар; назад+R1 — обратный удар (чтобы не терять приёмы
   с прошлой раскладки). Share — удар ногой с разворота. */
f = ready(65);
fakePads = [makePad({ 5: true })]; // R1
pump(2);
assert(f.p1.state === 'attack' && f.p1.currentAttack === f.p1.char.attacks.MP,
  'R1 = средний удар рукой');
fakePads = [];
pump(2);

f = ready(65);
fakePads = [makePad({ 14: true, 5: true })]; // D-pad влево (назад) + R1
pump(2);
assert(f.p1.state === 'attack' && f.p1.currentAttack === f.p1.char.attacks.special,
  'назад+R1 = обратный удар');
fakePads = [];
pump(2);

f = ready(65);
fakePads = [makePad({ 8: true })]; // Share
pump(2);
assert(f.p1.state === 'attack' && f.p1.currentAttack === f.p1.char.attacks.K,
  'Share = удар ногой с разворота');
fakePads = [];
pump(2);

let weaponCombo = null;
for (const key in f.p1.char.combos) {
  const c = f.p1.char.combos[key];
  if (c.seq && c.seq[0] === 'weaponPoint') weaponCombo = c;
}
assert(!!weaponCombo, 'у персонажа есть оружейное комбо');
if (weaponCombo) {
  let chainOk = true;
  for (let i = 0; i < weaponCombo.seq.length - 1; i++) {
    const a = f.p1.char.attacks[weaponCombo.seq[i]];
    if (!a || !a.cancelInto || a.cancelInto.indexOf(weaponCombo.seq[i + 1]) < 0) chainOk = false;
  }
  assert(chainOk, 'цепочка оружейного комбо разрешена через cancelInto');
}

/* ============================ 5. Серия ударов и бонус ============================ */
console.log('== 5. Серия LP -> MP -> HP с бонусом ==');
f = ready(50);
const p1 = f.p1, p2 = f.p2;
const hpStart = p2.health;
const comboMoves = [p1.char.attacks.LP, p1.char.attacks.MP, p1.char.attacks.HP];
/* Контракт урона с глобальным масштабом: каждый удар и бонус комбо
   проходят через MK.DAMAGE_SCALE до вычитания из здоровья. */
const rDmg = x => Math.max(1, Math.round(x * MK.DAMAGE_SCALE));
const expected = hpStart - (rDmg(comboMoves[0].dmg) + rDmg(comboMoves[1].dmg) + rDmg(comboMoves[2].dmg + 5));

fire('keydown', 'KeyK'); pump(1); fire('keyup', 'KeyK');     // LP
fire('keydown', 'KeyP'); pump(1); fire('keyup', 'KeyP');     // буфер MP
guard = awaitState(function () { return p1.currentAttack === p1.char.attacks.MP; }, 30);
assert(p1.currentAttack === p1.char.attacks.MP, 'LP отменяется в MP (' + guard + ' кадров)');
fire('keydown', 'KeyI'); pump(1); fire('keyup', 'KeyI');     // буфер HP
guard = awaitState(function () { return p1.currentAttack === p1.char.attacks.HP; }, 30);
assert(p1.currentAttack === p1.char.attacks.HP, 'MP отменяется в HP (' + guard + ' кадров)');
pump(16);
assert(p2.health === expected, 'урон серии с бонусом «Шквал» (' + p2.health + ' === ' + expected + ')');
assert(p1.comboName === 'Шквал', 'засчитано именованное комбо «Шквал»');
{
  const ui = MK.Game.getUI();
  assert(ui.comboText === 'ШКВАЛ' && ui.comboSub === '3 УДАРА',
    'UI показывает имя и число ударов серии (' + ui.comboText + ' / ' + ui.comboSub + ')');
}

/* ============================ 6. Комбо-брейкер ============================ */
console.log('== 6. Комбо-брейкер (стамина) ==');
function armCombo(attacker, target, hits, stamina) {
  target.state = 'hitstun';
  target.stateTimer = 60;
  target.stamina = stamina;
  target.invulnTimer = 0;
  target.y = MK.GROUND; target.vy = 0; target.vx = 0; target.airborne = false;
  attacker.state = 'attack';
  attacker.currentAttack = attacker.char.attacks.LP;
  attacker.attackFrame = 4;
  attacker.hasHit = true;
  attacker.comboCount = hits;
  attacker.comboTimer = 90;
  attacker.comboSeq = ['LP'];
  attacker.comboList = ['Быстрый удар'];
  attacker.comboApplied = {};
  attacker.comboName = '';
  attacker.currentAttack && (attacker.hasHit = true);
}

/* Успешный брейкер: L1+R1 на DualSense. */
f = ready(55);
armCombo(f.p2, f.p1, 2, 100);
fakePads = [makePad({ 4: true, 5: true })];
pump(2);
assert(f.p1.state === 'breaker', 'L1+R1 в hitstun запускает брейкер (' + f.p1.state + ')');
assert(f.p1.stamina === 100 - MK.BREAKER_COST, 'брейкер списал стамину (' + f.p1.stamina + ')');
assert(f.p2.state === 'hitstun', 'атакующий прерван брейкером');
assert(f.p2.comboCount === 0, 'серия атакующего сброшена');
assert(f.p1.breakerSerial === 1, 'брейкер отмечен для UI');
assert(MK.Game.getUI().comboText === 'БРЕЙКЕР!', 'UI показывает «БРЕЙКЕР!»');
fakePads = [];
pump(2);

/* Недостаточно стамины — брейкера нет. */
f = ready(55);
armCombo(f.p2, f.p1, 2, MK.BREAKER_COST - 1);
tap('KeyR', 2);
assert(f.p1.state === 'hitstun', 'без стамины брейкер не срабатывает');
assert(f.p1.breakerSerial === 0, 'неудачный брейкер не засчитан');

/* Одиночный удар (ещё не серия) брейк не открывает. */
f = ready(55);
armCombo(f.p2, f.p1, 1, 100);
tap('KeyR', 2);
assert(f.p1.state === 'hitstun', 'после одного удара брейкер недоступен');

/* ============ 6b. Супер-приём: L1+R1 / R3, приоритет над ударом ============ */
console.log('== 6b. Супер-приём (L1+R1 / R3 / Enter) ==');
/* L1+R1 вне hitstun при полной шкале = супер, а не средний удар:
   сочетание держит weapon+rshift1, и удар съел бы нажатие первым. */
f = ready(55);
f.p1.meter = 100;
fakePads = [makePad({ 4: true, 5: true })];
pump(2);
assert(f.p1.state === 'super', 'L1+R1 при полной шкале запускает супер (' + f.p1.state + ')');
assert(f.p1.meter < 100, 'супер списал шкалу (' + f.p1.meter + ')');
assert(!!(f.p1.currentAttack && Object.values(f.p1.char.supS).some(function (s) { return s.atk === f.p1.currentAttack; })),
  'супер взял удар из supS');
fakePads = [];
pump(2);

/* R3 остаётся альтернативой супера. */
f = ready(55);
f.p1.meter = 100;
fakePads = [makePad({ 11: true })];
pump(2);
assert(f.p1.state === 'super', 'R3 по-прежнему запускает супер (' + f.p1.state + ')');
fakePads = [];
pump(2);

/* Шкала не полна: L1+R1 не супер (обычное поведение weapon+rshift1). */
f = ready(55);
f.p1.meter = f.p1.char.superCost - 1;
fakePads = [makePad({ 4: true, 5: true })];
pump(2);
assert(f.p1.state !== 'super', 'без полной шкалы L1+R1 супер не запускает (' + f.p1.state + ')');
fakePads = [];
pump(2);

/* ============================ 7. Оба броска ============================ */
console.log('== 7. Броски L2 (через себя) и R2 (вперёд) ==');
f = ready(52);
let hpBefore = f.p2.health;
fakePads = [makePad({ 6: true })]; // L2
pump(2);
assert(f.p2.state === 'thrown' && f.p2.throwKind === 'toss', 'L2 = бросок через себя (toss)');
assert(f.p1.throwDuration === MK.THROW_TOSS_TOTAL, 'тайминг L2 совпадает с клипом (' + f.p1.throwDuration + ')');
{
  const d = MK.localSprites.characters[MK.localSprites.bindings[f.p1.char.id]];
  const sel = MK.Sprites.selectPaired(f.p1, f.p2, d, 0);
  assert(!!(sel && sel.clip && sel.clip.frames.some(function (fr) { return fr.image === 'shoulder_load'; })),
    'L2 использует парную анимацию через плечо');
}
fakePads = [];
guard = awaitState(function () { return f.p2.state !== 'thrown'; }, 100);
assert(f.p2.health === hpBefore - f.p1.char.tossDmg,
  'L2 наносит урон броска (' + f.p2.health + ')');
assert(f.p2.throwKind === 'toss', 'после выпуска сохранён тип броска');
{
  const tossVx = Math.abs(f.p2.vx);
  const expectedVx = 6.5 * MK.massRatio(f.p1.mass, f.p2.mass);
  assert(Math.abs(tossVx - expectedVx) < 1e-6,
    'L2 учитывает массу цели (' + tossVx.toFixed(2) + ' = ' + expectedVx.toFixed(2) + ')');
  assert(tossVx < 6.5, 'тяжёлого КЕНДЗИ бросить дальше базового нельзя');
}
{
  let flightFrames = 0;
  while (f.p2.airborne && flightFrames < 80) { pump(1); flightFrames++; }
  assert(f.p2.x < f.p1.x,
    'L2 переносит противника за спину бросающего (' +
    f.p2.x.toFixed(1) + ' < ' + f.p1.x.toFixed(1) + ')');
}

f = ready(52);
hpBefore = f.p2.health;
fakePads = [makePad({ 7: true })]; // R2
pump(2);
assert(f.p2.state === 'thrown' && f.p2.throwKind === 'throw', 'R2 = бросок вперёд');
assert(f.p1.throwDuration === MK.THROW_MOVES.chest.total, 'тайминг R2 совпадает с клипом (' + f.p1.throwDuration + ')');
fakePads = [];
guard = awaitState(function () { return f.p2.state !== 'thrown'; }, 100);
assert(f.p2.health === hpBefore - f.p1.char.throwDmg,
  'R2 наносит урон броска (' + f.p2.health + ')');
assert(f.p2.state === 'knockdown', 'R2 роняет противника (' + f.p2.state + ')');
assert(f.p2.hitBy.throwStyle === 'chest' && !f.p2.launched, 'толчок Юми сбивает с ног без juggle');

/* ============================ 8. Масса персонажей ============================ */
console.log('== 8. Масса персонажей ==');
f = ready(60);
assert(f.p1.mass < f.p2.mass,
  'ЮМИ легче КЕНДЗИ (' + f.p1.mass + ' < ' + f.p2.mass + ')');

/* Одинаковый удар: КЕНДЗИ отлетает слабее, ЮМИ — сильнее. */
const massAtk = f.p1.char.attacks.LP;
f.p2.takeHit(massAtk, f.p1, false);
const kenjiKnockback = Math.abs(f.p2.vx);
f = ready(60);
f.p1.takeHit(massAtk, f.p2, false);
const yumiKnockback = Math.abs(f.p1.vx);
assert(yumiKnockback > kenjiKnockback,
  'лёгкая ЮМИ отлетает дальше КЕНДЗИ (' +
  yumiKnockback.toFixed(2) + ' > ' + kenjiKnockback.toFixed(2) + ')');
assert(Math.abs(yumiKnockback -
  massAtk.pushX * MK.massRatio(f.p2.mass, f.p1.mass)) < 1e-6,
  'отброс ЮМИ считается через отношение масс');

/* При столкновении на земле лёгкая ЮМИ отодвигается сильнее. */
f = ready(60);
clearKeys();
f.p1.x = 300;
f.p2.x = 320;
pump(1);
const yumiMoved = 300 - f.p1.x;
const kenjiMoved = f.p2.x - 320;
assert(yumiMoved > 0 && kenjiMoved > 0, 'столкновение расталкивает обоих');
assert(yumiMoved > kenjiMoved,
  'ЮМИ отодвигается при столкновении сильнее (' +
  yumiMoved.toFixed(1) + ' > ' + kenjiMoved.toFixed(1) + ')');

/* ============================ 9. MK3-битдаун, блок, присед ============================ */
console.log('== 9. MK3-битдаун: 4 прямых, блок, присед, бросок/прыжок после блока ==');

/* 9.1 Четыре стоячих прямых подряд: четвёртый — stumble/pushback,
   затем короткий запрет на новый прямой (high punch trick из MK3). */
f = ready(55);
const chainHp = f.p2.health;
for (let i = 0; i < 10; i++) {
  fire('keydown', 'KeyI'); pump(1); fire('keyup', 'KeyI'); pump(7);
  if (f.p1.punchLock > 0) break;
}
assert(f.p1.punchLock > 0, 'четвёртый прямой подряд включает stumble-отброс');
/* Все четыре прямых — один и тот же удар; hitBy.dmg уже с масштабом. */
const straightDmg = f.p2.hitBy.dmg;
assert(Math.abs((chainHp - f.p2.health) - 4 * straightDmg) < 0.01,
  'серия из четырёх прямых нанесла ' + (4 * straightDmg) + ' урона (' + (chainHp - f.p2.health).toFixed(1) + ')');
assert(f.p2.hitBy && f.p2.hitBy.stumble === true, 'цель входит в stumble-анимацию');

/* Для P2-стрелок убираем стрелки у P1, иначе один и тот же ArrowRight
   читался бы как «вперёд» для P1 и «назад» для P2. */
release('ArrowLeft'); release('ArrowRight'); release('ArrowUp'); release('ArrowDown');
MK.Input.setKeyBinding('left', 'KeyA');
MK.Input.setKeyBinding('right', 'KeyD');
MK.Input.setKeyBinding('up', 'KeyW');
MK.Input.setKeyBinding('down', 'KeyS');

/* 9.2 Присед: прямой в лицо проходит над головой. */
f = ready(55);
hold('ArrowDown'); pump(4);
assert(f.p2.state === 'crouch' && !f.p2.blocking, 'P2 присел без блока');
const crouchHp = f.p2.health;
fire('keydown', 'KeyI'); pump(1); fire('keyup', 'KeyI');
pump(25);
assert(f.p2.health === crouchHp, 'прямой в лицо не попадает по присевшему');
release('ArrowDown'); pump(2);

/* 9.3 Блок: высокий прямой принимается, даёт blockstun и микрочип. */
f = ready(55);
hold('ArrowRight'); pump(3);
assert(f.p2.blocking && f.p2.blockHigh, 'удержание назад — высокий блок');
const blockHp = f.p2.health;
fire('keydown', 'KeyI'); pump(1); fire('keyup', 'KeyI');
guard = 0;
while (f.p2.state !== 'blockstun' && guard < 20) { pump(1); guard++; }
assert(f.p2.state === 'blockstun', 'прямой в лицо ставит блок и blockstun');
assert(Math.abs((blockHp - f.p2.health) - MK.CHIP_DAMAGE) < 1e-9,
  'блок пропускает 1 HP чипа (' + (blockHp - f.p2.health).toFixed(1) + ')');

/* 9.4 Бросок, нажатый во время blockstun, исполняется после «микрозадержки». */
fire('keydown', 'Numpad0'); pump(1); fire('keyup', 'Numpad0');
guard = 0;
while (f.p1.state !== 'thrown' && guard < 20) { pump(1); guard++; }
assert(f.p1.state === 'thrown' && f.p2.state === 'throw',
  'буферизованный бросок после блока срабатывает');
release('ArrowRight');

/* 9.5 После blockstun можно буферизовать прыжок назад. */
f = ready(55);
hold('ArrowRight'); pump(3);
fire('keydown', 'KeyI'); pump(1); fire('keyup', 'KeyI');
guard = 0;
while (f.p2.state !== 'blockstun' && guard < 20) { pump(1); guard++; }
assert(f.p2.state === 'blockstun', 'второй блок для проверки прыжка');
fire('keydown', 'ArrowUp'); pump(1); fire('keyup', 'ArrowUp');
let jumpedAway = false;
for (let i = 0; i < 16; i++) {
  pump(1);
  if (f.p2.airborne) { jumpedAway = true; break; }
}
assert(jumpedAway, 'буферизованный прыжок после блока срабатывает');
assert(f.p2.vx > 0, 'прыжок уводит P2 назад, от противника');
release('ArrowRight'); pump(2);

/* 9.6 Блокированный супер — тоже только крошечный чип, 2 HP. */
{
  f = ready(55);
  const superAtk = Object.values(f.p1.char.supS)[0].atk;
  f.p2.health = 100;
  f.p2.takeHit(superAtk, f.p1, true);
  assert(Math.abs((100 - f.p2.health) - MK.CHIP_DAMAGE_SUPER) < 1e-9,
    'блокированный супер снимает 2 HP чипа (' + (100 - f.p2.health).toFixed(1) + ')');
}

/* 9.7 Блок держит место: отблокированный удар не скользит,
   сидячий блок (назад+вниз) вообще не двигается. */
f = ready(55);
hold('ArrowRight'); pump(3);
fire('keydown', 'KeyI'); pump(1); fire('keyup', 'KeyI');
let xPreStun = f.p2.x;
guard = 0;
while (f.p2.state !== 'blockstun' && guard < 20) { xPreStun = f.p2.x; pump(1); guard++; }
assert(f.p2.state === 'blockstun', 'третий блок для проверки удержания места');
const xStun = f.p2.x;
guard = 0;
while (f.p2.state === 'blockstun' && guard < 20) pump(1);
const xAfter = f.p2.x;
assert(Math.abs(xAfter - xStun) < 1e-6,
  'blockstun не скользит (' + (xAfter - xStun).toFixed(2) + ')');
/* Смещение за окно блока не выше одного шага ходьбы назад (боец шёл
   до удара); отброс от блокированного удара поверх шага = 0. */
assert(xAfter - xPreStun <= MK.WALK_SPEED_BACK + 1e-6,
  'блок держит место, без отброса (' + (xAfter - xPreStun).toFixed(2) + ')');
release('ArrowRight'); pump(2);

/* Сидячий блок: назад+вниз = сидит на месте, без скольжения. */
f = ready(55);
const xCrouch = f.p2.x;
hold('ArrowRight'); hold('ArrowDown'); pump(20);
assert(f.p2.blocking && f.p2.blockLow, 'назад+вниз = низкий блок');
assert(f.p2.state === 'crouch', 'сидячий блок = состояние crouch (' + f.p2.state + ')');
assert(Math.abs(f.p2.x - xCrouch) < 1e-6,
  'сидячий блок не едет (' + (f.p2.x - xCrouch).toFixed(2) + ')');
release('ArrowDown'); release('ArrowRight'); pump(2);

/* Задний шаг остаётся: удержание назад без приседа = ходьба назад. */
f = ready(55);
const xWalk = f.p2.x;
hold('ArrowRight'); pump(20);
assert(f.p2.x > xWalk + 5 && f.p2.state === 'walk',
  'удержание назад = ходьба назад (' + (f.p2.x - xWalk).toFixed(2) + ', ' + f.p2.state + ')');
release('ArrowRight'); pump(2);

MK.Input.resetBindings();
release('ArrowLeft'); release('ArrowRight'); release('ArrowUp'); release('ArrowDown');
clearKeys();

/* ============================ 10. Finish Him / Fatality ============================ */
console.log('== 10. Finish Him, фаталити и обезглавливание ==');
f = ready(55);
f.p2.health = 4;             // прямой в корпус (6 урона × 0.7 масштаба = 4) добивает
pump(2);
tap('KeyK', 2);              // прямой в корпус — добивает, но оставляет на коленях
guard = awaitState(function () { return state() === 'finish'; }, 30);
assert(state() === 'finish', 'нокаут переводит бой в Finish Him');
assert(f.p2.finishPose === 'kneel', 'после удара в корпус противник на коленях (' + f.p2.finishPose + ')');
{
  const ui = MK.Game.getUI().finish;
  assert(ui && ui.allow === true && ui.pose === 'kneel', 'коленопреклонённого можно добить фаталити');
}
{
  const x1 = f.p1.x, x2 = f.p2.x;
  f.p1.x = 100; f.p2.x = 850;
  const far = MK.Game.getUI().finish;
  assert(far && far.inRange === false && far.ranged === false,
    'холодное оружие (веер ЮМИ) не добивает с дальней дистанции');
  f.p1.x = x1; f.p2.x = x2;
  assert(MK.Game.getUI().finish.inRange === true,
    'вблизи фаталити ЮМИ снова доступно');
}
assert(MK.Effects.heads.length === 0, 'голова ещё не отрублена — нет авто-добивания');
pump(2);
/* Фаталити ЮМИ на DualSense: назад, назад + верхняя рука (D-pad ←, ←, □). */
fakePads = [];
pump(2);
padTap({ 14: true });
padTap({ 14: true });
padTap({ 2: true });
guard = awaitState(function () {
  const u = MK.Game.getUI().finish;
  return !!(u && u.phase === 'fatality');
}, 40);
assert(guard < 40, 'ввод ← ← + □ (DualSense) запускает фаталити');
guard = awaitState(function () {
  const u = MK.Game.getUI().finish;
  return !!(u && u.cutDone);
}, 60);
assert(guard < 60, 'голова отделяется в кадре фаталити');
assert(MK.Effects.heads.length > 0,
  'отрубленная голова стала отдельным объектом (' + MK.Effects.heads.length + ')');
assert(f.p2.finishPose === 'beheaded', 'тело перешло в состояние без головы');

/* Дожидаемся конца фаталити и следующего раунда. */
guard = awaitState(function () { return state() !== 'finish'; }, 200);
assert(state() === 'roundEnd' || state() === 'gameOver', 'после фаталити раунд завершён');
awaitState(function () { return state() === 'fight'; }, 300);

/* ============================ 11. DualSense Menu ============================ */
console.log('== 11. Options/Menu открывает меню ==');
fakePads = [makePad({ 9: true })];
pump(2);
assert(MK.Game.getState() === 'menu', 'Options/Menu из боя открывает главное меню');
fakePads = [];
pump(2);

/* ============ 11b. Backspace из боя = клавиатура не заперта в бою ============ */
console.log('== 11b. Backspace из боя открывает меню ==');
{
  const f = ready(55);
  MK.Game.debugApi.spawn(f.p1.char.id, f.p2.char.id, { vs: 'none', dist: 55 });
  pump(2);
  assert(MK.Game.getState() === 'fight', 'бой для проверки Backspace');
  fire('keydown', 'Backspace');
  pump(2);
  assert(MK.Game.getState() === 'menu', 'Backspace из боя открывает меню');
  pump(6); // удержание в меню ничего не делает — цикла меню-бой нет
  assert(MK.Game.getState() === 'menu', 'удержание Backspace в меню не зацикливается');
  fire('keyup', 'Backspace');
  pump(2);
  MK.Game.debugApi.spawn(f.p1.char.id, f.p2.char.id, { vs: 'none', dist: 55 });
  pump(2);
  fire('keydown', 'Backspace');
  pump(2);
  assert(MK.Game.getState() === 'menu', 'edge снова работает после отпускания');
  fire('keyup', 'Backspace');
  pump(2);
}

{
  console.log('== Лобсанг. Ладонь из приседа ==');
  MK.Game.debugApi.spawn('monk','kenji',{dist:61});
  pump(95);
  const {p1,p2}=fighters();
  const attack=p1.char.attacks.crouchPunch;
  const initialHealth=p2.health;
  hold('KeyS');
  pump(2);
  const crouchHeight=p1.bodyRect().h;
  tap('KeyK',1);
  assert(p1.currentAttack===attack,'вниз + нижняя рука запускает удар из приседа');
  assert(p1.bodyRect().h===crouchHeight,'удар сохраняет высоту приседа');
  awaitState(()=>p2.health<initialHealth,attack.startup+attack.active);
  assert(p1.hasHit && p2.health<initialHealth,'ладонь попадает на рабочей дистанции');
  assert(p1.attackFrame===attack.startup,'попадание совпадает с выпрямлением руки');
  pump(attack.active+attack.recovery+8);
  assert(p1.state==='crouch','после удара боец остаётся в приседе');
  release('KeyS');
  pump(2);
  tap('KeyK',1);
  assert(p1.currentAttack===p1.char.attacks.LP,'без клавиши вниз срабатывает стоячий удар');
}

{
  console.log('== Дальность оружия и активный кадр ==');
  for (const [fighter, victim, code, id, distance, direction, shouldHit] of [
    ['monk','priest','KeyK','weaponPoint',180,1,true],
    ['monk','priest','KeyK','weaponPoint',180,-1,true],
    ['monk','priest','KeyK','weaponPoint',235,1,false],
    ['monk','priest','KeyI','weaponRise',146,1,true],
    ['priest','monk','KeyK','weaponPoint',135,-1,true],
    ['priest','monk','KeyK','weaponPoint',183,-1,false],
    ['yumi','kenji','KeyK','weaponPoint',108,1,true],
    ['kenji','yumi','KeyK','weaponPoint',124,1,true]
  ]) {
    MK.Game.debugApi.spawn(fighter,victim,{dist:distance});
    pump(95);
    const {p1,p2}=fighters();
    p1.reset(480-direction*distance/2);
    p2.reset(480+direction*distance/2);
    pump(2);
    const attack=p1.char.attacks[id], health=p2.health;
    hold('Semicolon');
    tap(code,1);
    release('Semicolon');
    assert(p1.currentAttack===attack, fighter+' ввод '+id);
    assert(p1.attackRect()===null, fighter+' замах без урона');
    awaitState(()=>p2.health<health,attack.startup+attack.active);
    assert((p2.health<health)===shouldHit, fighter+' '+direction+' '+distance+' px');
    if(shouldHit) assert(!!p1.attackRect()?.edge, fighter+' контакт с оружием в активной фазе');
  }
}

/* ============================ 12. Итог ============================ */
console.log('== 12. Исключения ==');
assert(frameErrors === 0, 'ни одного исключения за прогон (' + frameErrors + ')');
console.log('');
if (failures === 0) {
  console.log('УПРАВЛЕНИЕ И МЕХАНИКИ: ВСЕ ПРОВЕРКИ ПРОШЛИ');
} else {
  console.log('ПРОВАЛЕНО: ' + failures);
  process.exitCode = 1;
}
