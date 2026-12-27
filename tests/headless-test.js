'use strict';
/* =========================================================================
 * Crimson Fury — headless-проверка РОВНО того сценария, который видит игрок:
 * загрузка страницы -> главное меню -> "ПРОТИВ КОМПЬЮТЕРА" -> выбор бойцов
 * -> бой. Проверяется, что после каждого нажатия gameState меняется.
 * ========================================================================= */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const GAME = require('path').resolve(__dirname, '..');

/* ---------- DOM-заглушки ---------- */
function makeGradient() { return { addColorStop: function () {} }; }
function makeCtx() {
  const t = {};
  return new Proxy(t, {
    get: function (o, p) {
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return function () { return makeGradient(); };
      if (p === 'measureText') return function () { return { width: 10 }; };
      if (p in o) return o[p];
      return function () {};
    },
    set: function (o, p, v) { o[p] = v; return true; }
  });
}
const ctxStub = makeCtx();

const containerHandlers = {};
const docHandlers = {};
const winHandlers = {};
const canvasStub = { width: 960, height: 540, getContext: function () { return ctxStub; } };
const containerStub = {
  focus: function () {},
  addEventListener: function (ev, cb) { (containerHandlers[ev] = containerHandlers[ev] || []).push(cb); }
};

const sandbox = {
  window: {
    addEventListener: function (ev, cb) { (winHandlers[ev] = winHandlers[ev] || []).push(cb); }
  },
  document: {
    getElementById: function (id) { return id === 'gameCanvas' ? canvasStub : containerStub; },
    addEventListener: function (ev, cb) { (docHandlers[ev] = docHandlers[ev] || []).push(cb); }
  },
  navigator: { getGamepads: function () { return []; } },
  requestAnimationFrame: function () { return 0; },
  setTimeout: function () { return 0; },
  console: console
};
const context = vm.createContext(sandbox);

/* ---------- загрузка страницы как в браузере ---------- */
const html = fs.readFileSync(path.join(GAME, 'index.html'), 'utf8');
const scriptSrcs = [];
const re = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g;
let m;
while ((m = re.exec(html)) !== null) {
  const body = m[1];
  const srcM = /src="([^"]+)"/.exec(m[0]);
  if (srcM) scriptSrcs.push(srcM[1]);
  else if (body.trim()) vm.runInContext(body, context, { filename: 'index.html:inline' });
}
for (const src of scriptSrcs) {
  const srcPath = src.split('?')[0];
  vm.runInContext(fs.readFileSync(path.join(GAME, srcPath), 'utf8'), context, { filename: srcPath });
}

vm.runInContext('globalThis.__MK = MK;', context);
const MK = sandbox.__MK;

/* ---------- pump / ввод ---------- */
let frameErrors = 0;
let rafPending = 0;
sandbox.requestAnimationFrame = function (cb) { rafPending = cb; return 1; };
/* перезапуск цикла: game.js уже вызвал loop() при DOMContentLoaded,
   но наш raf был no-op — запустим цикл вручную */
function pump(n) {
  for (let i = 0; i < n; i++) {
    const cb = rafPending; rafPending = null;
    if (!cb) break;
    try { cb(Date.now()); } catch (e) { frameErrors++; console.log('FRAME ERROR: ' + e.stack); }
  }
}
function fire(type, code) {
  const ev = { code: code, repeat: false, preventDefault: function () {} };
  (winHandlers[type] || []).forEach(function (cb) { cb(ev); });
}
function tap(code) {
  fire('keydown', code);
  pump(2);
  fire('keyup', code);
  pump(1);
}

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.log('FAIL: ' + msg); }
  else console.log('  ok: ' + msg);
}

/* ---------- сценарий игрока ---------- */
(winHandlers['DOMContentLoaded'] || []).forEach(function (cb) { cb(); });
pump(1);
assert(MK.Game.getState() === 'menu', 'страница загрузилась, игра в меню');

tap('KeyK');
assert(MK.Game.getState() === 'select', 'K в меню -> выбор бойцов');

tap('KeyK');
tap('KeyK');
assert(MK.Game.getState() === 'fight', 'два K -> бой начался');

/* пара кадров боя */
const f = MK.Game.getFighters();
assert(f.p1 && f.p2, 'бойцы на месте');
pump(95);                      // ждём окончания анонса "РАУНД 1" (ввод заблокирован)
f.p2.dizzyTimer = 600;         // заморозить ИИ, чтобы удар гарантированно landed
f.p2.blocking = false;         // в dizzy блок сброшен — удар должен пройти чисто
/* ИИ мог подпрыгнуть перед заморозкой — дождёмся приземления,
   иначе апперкот промахнётся над головой (нелетающий тест-артефакт) */
{
  let g = 0;
  while (f.p2.airborne && g < 120) { pump(1); g++; }
}
f.p1.x = f.p2.x - 60;
f.p1.state = 'idle'; f.p1.stateTimer = 0;
const hp0 = f.p2.health;
tap('KeyI');                   // апперкот
pump(40);
assert(f.p2.health < hp0, 'удар в бою работает (' + hp0 + ' -> ' + f.p2.health + ')');

assert(frameErrors === 0, 'ноль исключений');

console.log(failures === 0 ? '\nВСЕ ПРОВЕРКИ ПРОШЛИ' : '\nПРОВАЛЕНО: ' + failures);
process.exitCode = failures === 0 ? 0 : 1;
