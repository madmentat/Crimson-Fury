'use strict';
/* Тест физики: прыжок с инерцией, удар в прыжке не зависает,
   переброска летит дальше, juggle. */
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
const winHandlers = {};
const rafQueue = [];
const sandbox = {
  window: { addEventListener: function (ev, cb) { (winHandlers[ev] = winHandlers[ev] || []).push(cb); } },
  document: { getElementById: function () { return { width: 960, height: 540, getContext: function () { return ctxStub; }, focus: function(){}, addEventListener: function(){} }; } },
  navigator: { getGamepads: function () { return []; } },
  requestAnimationFrame: function (cb) { rafQueue.push(cb); return rafQueue.length; },
  setTimeout: setTimeout, clearTimeout: clearTimeout, console: console
};
const context = vm.createContext(sandbox);
for (const f of ['js/core.js', 'js/fighter.js', 'assets/fighters/physics.js', 'js/characters.js', 'assets/fighters/offline.js', 'assets/fighters/priest/last-bell.js', 'js/sprites.js', 'js/effects.js', 'js/bloodfx.js', 'js/renderer.js', 'js/ai.js', 'js/game.js']) {
  vm.runInContext(fs.readFileSync(path.join(GAME, f), 'utf8'), context, { filename: f });
}
vm.runInContext('globalThis.__MK = MK;', context);
const MK = sandbox.__MK;

let frameErrors = 0;
function pump(n) {
  for (let i = 0; i < n; i++) {
    const cbs = rafQueue.splice(0, rafQueue.length);
    for (const cb of cbs) { try { cb(Date.now()); } catch (e) { frameErrors++; console.log('FRAME ERROR: ' + e.stack); } }
  }
}
function fire(type, code) {
  const ev = { code: code, repeat: false, preventDefault: function () {} };
  (winHandlers[type] || []).forEach(function (cb) { cb(ev); });
}
function tap(code, hold) { fire('keydown', code); pump(hold || 2); fire('keyup', code); pump(1); }
function hold(code) { fire('keydown', code); }
function release(code) { fire('keyup', code); }

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.log('FAIL: ' + msg); }
  else console.log('  ok: ' + msg);
}

/*直接进入 бой*/
(winHandlers['DOMContentLoaded'] || []).forEach(function (cb) { cb(); });
pump(1);
tap('KeyK'); tap('KeyK'); tap('KeyK');
pump(95); // анонс
let f = MK.Game.getFighters();
const p1 = f.p1, p2 = f.p2;
p2.dizzyTimer = 9999; p2.state = 'dizzy'; // заморозить ИИ
pump(2);

console.log('== 1. Прыжок вперёд сохраняет инерцию ==');
p1.x = 300; p1.y = MK.GROUND; p1.vx = 0; p1.vy = 0; p1.airborne = false; p1.state = 'idle';
let minY = p1.y;
hold('KeyD');           // вперёд (facing=1)
hold('KeyW');           // вверх
pump(4);
minY = Math.min(minY, p1.y);
release('KeyW');
assert(p1.state === 'jump' || p1.airborne, 'боец в воздухе после прыжка');
const vxAfterJump = p1.vx;
assert(vxAfterJump > 2.5, 'горизонтальная скорость прыжка задана (' + vxAfterJump.toFixed(2) + ')');
// летим в сторону, отпустив клавиши — инерция сохраняется
release('KeyD');
const xMid = p1.x;
pump(8);
minY = Math.min(minY, p1.y);
assert(p1.x > xMid, 'персонаж продолжает лететь по инерции после отпускания клавиш (' + xMid.toFixed(1) + ' -> ' + p1.x.toFixed(1) + ')');
assert(p1.vx > 1.5, 'vx сохраняется в воздухе (' + p1.vx.toFixed(2) + ')');
// ждём приземления
let guard = 0;
while (p1.airborne && guard < 120) { pump(1); minY = Math.min(minY, p1.y); guard++; }
assert(!p1.airborne, 'приземлился');
assert(p1.y === MK.GROUND, 'y == GROUND после приземления');
assert(MK.GROUND - minY < 190, 'прыжок Юми стал ниже (' + (MK.GROUND - minY).toFixed(1) + ' px)');
assert(guard + 12 < 60, 'Юми не зависает в воздухе (' + (guard + 12) + ' кадров)');

console.log('== 2. Удар в прыжке НЕ зависает в воздухе ==');
p1.x = 300; p1.y = MK.GROUND; p1.vx = 0; p1.vy = 0; p1.airborne = false; p1.state = 'idle'; p1.landLag = 0;
hold('KeyD'); hold('KeyW');
pump(3);
release('KeyD');
release('KeyW');
// ждём вершину прыжка (vy >= 0), чтобы проверить именно фазу ПАДЕНИЯ
let guard2 = 0;
while (p1.vy < 0 && guard2 < 60) { pump(1); guard2++; }
// в воздухе (в фазе падения) жмём удар рукой (KeyI = armHi = HP)
hold('KeyI');
pump(2);
const attackedInAir = p1.state === 'attack' && p1.airborne;
assert(attackedInAir, 'удар в прыжке выполнен (' + p1.state + ', airborne=' + p1.airborne + ')');
const yAtAttack = p1.y;
pump(6);
assert(p1.y > yAtAttack, 'вертикаль продолжает падать во время удара в прыжке (' + yAtAttack.toFixed(1) + ' -> ' + p1.y.toFixed(1) + ')');
release('KeyI');
guard = 0;
while (p1.airborne && guard < 120) { pump(1); guard++; }
assert(!p1.airborne && p1.y === MK.GROUND, 'после air-атаки персонаж упал на землю (не завис)');

console.log('== 3. Прыжок назад летит назад ==');
p1.x = 500; p1.y = MK.GROUND; p1.vx = 0; p1.vy = 0; p1.airborne = false; p1.state = 'idle'; p1.landLag = 0;
p1.facing = 1; // противник справа
const x0 = p1.x;
hold('KeyA'); // назад
hold('KeyW');
pump(4);
release('KeyW'); release('KeyA');
pump(10);
assert(p1.x < x0, 'прыжок назад сдвигает влево (' + x0.toFixed(1) + ' -> ' + p1.x.toFixed(1) + ')');
assert(p1.jumpKind === 'back', 'jumpKind === back');
guard = 0;
while (p1.airborne && guard < 120) { pump(1); guard++; }

console.log('== 4. переброска (Semicolon+Space) летит ДАЛЬКО ==');
p1.x = 400; p1.y = MK.GROUND; p1.vx = 0; p1.vy = 0; p1.airborne = false; p1.state = 'idle'; p1.landLag = 0; p1.currentAttack = null;
p2.x = 450; p2.y = MK.GROUND; p2.state = 'idle'; p2.dizzyTimer = 0; p2.vx = 0; p2.vy = 0; p2.airborne = false; p2.isDead = false; p2.health = 100;
p1.facing = 1;
/* Semicolon (weapon / модификатор броска) + Space (throwForward) =
   бросок через себя. На DualSense это отдельная кнопка L2. */
hold('Semicolon'); hold('Space');
pump(2);
release('Semicolon'); release('Space');
const thrownState = p2.state;
assert(thrownState === 'thrown', 'бросок через себя схватил противника (' + thrownState + ')');
assert(p2.throwKind === 'toss', 'тип = toss');
guard = 0;
while (p2.state === 'thrown' && guard < 80) { pump(1); guard++; }
assert(p2.state === 'hitstun' || p2.state === 'knockdown', 'после броска через себя противник в hitstun/knockdown (' + p2.state + ')');
const tossVx = p2.vx;
assert(Math.abs(tossVx) > 3, 'бросок через себя задал летящую скорость (' + tossVx.toFixed(2) + ')');
guard = 0;
while (p2.airborne && guard < 120) { pump(1); guard++; }
assert(!p2.airborne, 'противник приземлился после переброски');

console.log('== 5. Обычный бросок (Space) рончает перед собой ==');
p1.x = 400; p1.y = MK.GROUND; p1.vx = 0; p1.vy = 0; p1.airborne = false; p1.state = 'idle'; p1.landLag = 0; p1.currentAttack = null;
p2.x = 450; p2.y = MK.GROUND; p2.state = 'idle'; p2.vx = 0; p2.vy = 0; p2.airborne = false; p2.health = 100; p2.hitstun = 0;
hold('Space');
pump(2);
release('Space');
assert(p2.state === 'thrown' && p2.throwKind === 'throw', 'обычный бросок схватил (' + p2.state + '/' + p2.throwKind + ')');
guard = 0;
while (p2.state === 'thrown' && guard < 80) { pump(1); guard++; }
assert(p2.state === 'knockdown', 'обычный бросок рончает (' + p2.state + ')');
guard = 0;
while (p2.state !== 'idle' && guard < 200) { pump(1); guard++; }

console.log('== 6. Подброс (launch) = juggle-полёт ==');
p2.x = 460; p2.y = MK.GROUND; p2.state = 'idle'; p2.vx = 0; p2.vy = 0; p2.airborne = false; p2.health = 100;
const hpBefore = p2.health;
p1.x = 410; p1.state = 'idle'; p1.currentAttack = null;
// апперкот с launch: -4
const hpAtk = p1.char.attacks.HP;
p2.takeHit(hpAtk, p1, false);
assert(p2.airborne === true, 'подброс выставил airborne');
assert(p2.launched === true, 'подброс выставил launched (juggle)');
assert(Math.abs(p2.vy - hpAtk.launch * MK.launchScale(p1.mass, p2.mass)) < 0.01, 'vy = launch × launchScale');
guard = 0;
while (p2.airborne && guard < 120) { pump(1); guard++; }
assert(!p2.airborne, 'после подброса приземлился');

console.log('== 7. Сильный горизонтальный удар валит на спину ==');
{
  const TestFighter=vm.runInContext('Fighter',context);
  const roll=MK.CHAR_BY_ID.robot.attacks.rollKick;
  const slideDistance=(attackerId,defenderId,attack,dir)=>{
    const attacker=new TestFighter(MK.CHAR_BY_ID[attackerId],1,'p1');
    const defender=new TestFighter(MK.CHAR_BY_ID[defenderId],-1,'p2');
    attacker.x=480-dir*35;
    defender.x=480+dir*35;
    defender.facing=dir;
    const from=defender.x;
    defender.takeHit(attack,attacker,false);
    const fell=defender.hitBy.backFall && defender.airborne && !defender.launched;
    for(let i=0;i<60 && defender.airborne;i++) defender.update(attacker,null);
    return {defender,fell,travel:(defender.x-from)*dir};
  };
  for (const dir of [-1,1]) {
    const heavy=slideDistance('robot','robot',roll,dir);
    const light=slideDistance('robot','yumi',roll,dir);
    const stronger=slideDistance('robot','robot',{...roll,knockback:10},dir);
    const mismatch=slideDistance('yumi','robot',{...roll,knockback:10},dir);
    assert(heavy.fell && heavy.travel>70,'равный тяжёлый соперник отлетает от атакующего');
    assert(heavy.defender.y===MK.GROUND && heavy.defender.state==='knockdown',
      'после приземления тяжёлый соперник лежит на спине');
    assert(light.travel>heavy.travel && stronger.travel>heavy.travel,
      'меньшая масса цели и более сильный удар увеличивают дальность');
    assert(!mismatch.fell && mismatch.defender.state==='hitstun',
      'слишком лёгкий атакующий не валит тяжёлого соперника');
  }
}

console.log('== 8. Бег (двойной тап вперёд) ==');
guard = 0;
while (p1.state !== 'idle' && guard < 200) { pump(1); guard++; }
p1.x = 200; p1.y = MK.GROUND; p1.vx = 0; p1.vy = 0; p1.airborne = false; p1.state = 'idle';
p1.running = false; p1.runTapTimer = 0; p1.runTimer = MK.RUN_MAX_FRAMES;
p2.x = 700; p2.dizzyTimer = 9999;
const xWalkStart = p1.x;
hold('KeyD');
pump(2);
release('KeyD');
pump(2);
hold('KeyD');
pump(2);
assert(p1.running === true, 'двойной тап вперёд запустил бег');
assert(p1.state === 'run', 'состояние бега = run');
const xRunStart = p1.x;
pump(10);
const distRun = p1.x - xRunStart;
assert(distRun > MK.RUN_SPEED * 5, 'бег быстрее ходьбы (' + distRun.toFixed(1) + ' px за 10 кадров)');
assert(p1.char.physics && p1.char.physics.runSpeed > 7, 'бег Юми ускорен контрактом (' +
  (p1.char.physics ? p1.char.physics.runSpeed : '?') + ' px/кадр)');
assert(distRun > 68, 'ускоренный бег Юми даёт больше дистанции (' + distRun.toFixed(1) + ' px)');
release('KeyD');
pump(3);
assert(p1.running === false, 'отпускание направления останавливает бег');
assert(p1.state === 'idle' || p1.state === 'walk', 'после бега состояние свободное (' + p1.state + ')');

console.log('== 9. Парная анимация броска (спрайты) ==');
if (MK.Sprites && MK.Sprites.selectPaired) {
  // заморозим ИИ и устроим захват
  guard = 0;
  while (p1.state !== 'idle' && guard < 200) { pump(1); guard++; }
  p1.x = 300; p1.y = MK.GROUND; p1.state = 'idle'; p1.currentAttack = null;
  p1.vx = 0; p1.vy = 0; p1.airborne = false;
  p2.x = 350; p2.y = MK.GROUND; p2.state = 'idle'; p2.health = 100; p2.isDead = false;
  p2.dizzyTimer = 0; p2.vx = 0; p2.vy = 0; p2.airborne = false;
  hold('Space');
  pump(2);
  release('Space');
  assert(p1.state === 'throw' && p2.state === 'thrown', 'захват для проверки парной анимации (' + p1.state + '/' + p2.state + ')');
  assert(p1.throwDuration > 0, 'у бросающего есть throwDuration (' + p1.throwDuration + ')');
  // selectPaired должна вернуть кадр с позой и partner-позой
  const skinData = MK.localSprites ? MK.localSprites.characters[MK.localSprites.bindings[p1.char.id]] : null;
  if (skinData) {
    const sel = MK.Sprites.selectPaired(p1, p2, skinData, 0);
    assert(sel && sel.frame, 'selectPaired вернул кадр');
    assert(sel && sel.frame.partner, 'в кадре есть поза схваченного (partner)');
    // тайминг: фаза захвата в первые ~18 кадров
    const selEarly = MK.Sprites.selectPaired(p1, p2, skinData, 0);
    assert(selEarly.frame.image === 'idle' || selEarly.frame.image === 'grab',
      'начало анимации — захват (' + selEarly.frame.image + ')');
  }
  guard = 0;
  while (p1.state === 'throw' && guard < 120) { pump(1); guard++; }
  assert(p1.state === 'idle', 'после броска бросающий вернулся в idle');
  guard = 0;
  while (p2.state !== 'idle' && p2.state !== 'knockdown' && p2.state !== 'hitstun' && guard < 200) { pump(1); guard++; }
} else {
  assert(false, 'selectPaired доступен');
}

console.log('== 10. Броски у края и смена стороны ==');
function traceThrow(id,targetId,second,dir,kind,knockout=false) {
  MK.Game.debugApi.spawn(second ? targetId : id, second ? id : targetId, {dist:54});
  const pair=MK.Game.getFighters();
  const attacker=second ? pair.p2 : pair.p1;
  const target=second ? pair.p1 : pair.p2;
  attacker.x=dir===1 ? MK.STAGE_RIGHT-54 : MK.STAGE_LEFT+54;
  target.x=attacker.x+dir*54;
  if(knockout)target.health=1;
  const health=target.health;
  assert(attacker.tryGrab(target,kind),id+' захватывает у края');
  let peak=0,bounce=false,releaseVx=0,releaseVy=0,releaseGap=0,damage=0,elapsed=0,finishY=null;
  while(elapsed++<110 && (attacker.state==='throw'||target.airborne||target.state==='knockdown')){
    const held=target.state==='thrown';
    const pending=target.throwImpactPending;
    pump(1);
    peak=Math.max(peak,MK.GROUND-target.y);
    if(held && target.state!=='thrown'){
      releaseVx=target.vx*dir;
      releaseVy=target.vy;
      releaseGap=(target.x-attacker.x)*dir;
      damage=health-target.health;
    }
    if(pending&&!target.throwImpactPending&&target.vy<0)bounce=true;
    if(MK.Game.getState()==='finish'){
      finishY=target.y;
      break;
    }
    if([attacker.x,target.x].some(x=>x<MK.STAGE_LEFT||x>MK.STAGE_RIGHT))throw Error('Бросок вышел за край арены');
  }
  return {peak,bounce,releaseVx,releaseVy,releaseGap,damage,finishY};
}
const light=traceThrow('yumi','kenji',false,1,'throw');
const mirrored=traceThrow('yumi','kenji',true,-1,'throw');
assert(light.releaseVx===mirrored.releaseVx && light.releaseGap===mirrored.releaseGap &&
  light.peak===mirrored.peak,'толкание зеркально для обоих игроков');
const heavyTarget=traceThrow('yumi','robot',false,1,'throw');
assert(heavyTarget.releaseVx<light.releaseVx,'тяжёлая цель принимает меньший импульс');
const slam=traceThrow('robot','gopnik',true,-1,'throw');
assert(slam.peak>=60 && slam.releaseVy>0 && slam.bounce && slam.damage===16,
  'Бостон поднимает, бросает вниз, отскакивает от пола и наносит урон один раз');
const toss=traceThrow('monk','yumi',false,1,'toss');
assert(toss.releaseGap<0 && toss.releaseVx<0 && toss.peak<155,'переброска выпускает цель сзади по короткой дуге');
const ko=traceThrow('robot','kenji',false,1,'throw',true);
assert(ko.finishY===MK.GROUND,'после добивающего броска нокаут ждёт удара о пол');

assert(frameErrors === 0, 'ноль исключений (' + frameErrors + ')');

console.log(failures === 0 ? '\nФИЗИКА: ВСЕ ПРОВЕРКИ ПРОШЛИ' : '\nПРОВАЛЕНО: ' + failures);
process.exitCode = failures ? 1 : 0;
