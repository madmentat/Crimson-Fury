'use strict';
/* Подкапотный дебаг-режим Crimson Fury:
 *   MK.Debug.spawn(a, b, opts)   — спавнить любой бой в обход меню
 *                                  (opts: {dist, vs:'ai'|'2p', finish, winner});
 *   MK.Debug.finisher(opts)      — сразу фаза фаталити выбранным победителем;
 *   MK.Debug.pause() / step(n)   — заморозка кадра и покадровый шаг (скриншоты);
 *   MK.Debug.restart()           — повторить последний спавн с нуля;
 *   MK.Debug.quick()             — поп vs робот в фаталити через раз;
 *   MK.Debug.hud                 — оверлей: состояние, фаза, тик, и какие поз
 *                                  не хватает паку жертвы для клипа фаталити.
 * Включение: ?debug=1 или #debug в URL, клавиша F9, либо MK.Debug.enable().
 * Горячие клавиши (только при включённом режиме):
 *   F5 — пауза/продолжить · F6 — шаг +1 кадр · F7 — рестарт фаталити ·
 *   F8 — quick-спавн · F9 — скрыть/показать оверлей.
 * Файл ничего не ломает без включения: frameGate() возвращает 'run'. */
MK.Debug = (function () {
  let enabled = false;
  let paused = false;
  let stepBudget = 0;
  let hud = true;
  let last = null;                 // параметры последнего спавна для F7

  function api() { return (MK.Game && MK.Game.debugApi) || null; }

  /* Гейт кадра для игрового цикла: 'hold' — не обновлять, 'step' — один кадр. */
  function frameGate() {
    if (!enabled || !paused) return 'run';
    if (stepBudget > 0) { stepBudget--; return 'step'; }
    return 'hold';
  }

  function enable(v) { enabled = (v == null) ? true : !!v; return enabled; }
  function isEnabled() { return enabled; }

  function spawn(a, b, opts) {
    const g = api();
    if (!g || !g.spawn(a, b, opts)) return false;
    last = { a: a, b: b, opts: opts || {} };
    enabled = true;
    return true;
  }
  function finisher(opts) {
    const g = api();
    if (!g) return false;
    return !!g.finish(opts || {});
  }
  function restart() {
    if (!last) return false;
    return spawn(last.a, last.b, last.opts);
  }
  function quick() {
    return spawn('priest', 'robot', { dist: 120, finish: true, winner: 1 });
  }
  function pause(v) { paused = (v == null) ? !paused : !!v; return paused; }
  function isPaused() { return paused; }
  function step(n) { paused = true; stepBudget += Math.max(1, n || 1); }

  /* Диагностика: каких поз жертве не хватает для текущего клипа фаталити. */
  function missingPoses() {
    const g = api();
    if (!g || !MK.Sprites || !MK.Sprites.packs) return [];
    const f = g.getFinish();
    if (!f || !f.pairedFinisher) return [];
    const pack = MK.Sprites.packs.get(f.loser.char.id);
    if (!pack) return [];
    const frames = (f.pairedFinisher.clip && f.pairedFinisher.clip.frames) || [];
    const miss = {};
    for (let i = 0; i < frames.length; i++) {
      const name = (frames[i].partner || {}).image;
      if (name && !pack.images[name]) miss[name] = 1;
    }
    return Object.keys(miss);
  }

  function draw() {
    if (!enabled || !hud) return;
    const ctx = (MK.Renderer && MK.Renderer.getCtx) ? MK.Renderer.getCtx() : null;
    if (!ctx || !MK.Game) return;
    const g = api();
    const f = MK.Game.getFighters();
    const fs = g ? g.getFinish() : null;
    const lines = [];
    lines.push('DEBUG ' + (paused ? '[PAUSE]' : '[RUN]') + '  state=' + MK.Game.getState());
    if (f.p1 && f.p2) {
      lines.push('p1 ' + f.p1.char.id + ' x=' + Math.round(f.p1.x) + ' hp=' + f.p1.health +
                 '  p2 ' + f.p2.char.id + ' x=' + Math.round(f.p2.x) + ' hp=' + f.p2.health);
    }
    if (fs) {
      lines.push('finish: ' + fs.phase + '  el=' + fs.fatalityElapsed + '/' + fs.pairedDuration +
                 (fs.paired ? '  paired' : '') + '  mirror=' + fs.pairedMirror);
      const miss = missingPoses();
      if (miss.length) lines.push('victim poses missing: ' + miss.join(', ') + ' -> fallback');
    }
    lines.push('F5 pause · F6 step+1 · F7 restart · F8 spawn · F9 hud');
    ctx.save();
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let w = 0;
    for (let i = 0; i < lines.length; i++) w = Math.max(w, ctx.measureText(lines[i]).width);
    w += 12;
    const h = lines.length * 15 + 8;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(MK.W - w - 6, 6, w, h);
    ctx.fillStyle = '#7fff7f';
    for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], MK.W - w + 1, 11 + i * 15);
    ctx.restore();
  }

  function onKey(e) {
    const k = e.key;
    if (k !== 'F9' && !enabled) return;
    if (k === 'F9') { enabled = !enabled; e.preventDefault(); return; }
    if (!enabled) return;
    if (k === 'F5') { pause(); e.preventDefault(); }
    else if (k === 'F6') { step(1); e.preventDefault(); }
    else if (k === 'F7') { restart(); e.preventDefault(); }
    else if (k === 'F8') { quick(); e.preventDefault(); }
  }

  function checkUrl() {
    if (typeof location === 'undefined') return;
    const q = (location.search || '') + (location.hash || '');
    if (/[?#&]debug=1/.test(q) || /[?#&]debug($|&)/.test(q)) enabled = true;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKey);
    checkUrl();
  }

  return {
    enable: enable, isEnabled: isEnabled,
    spawn: spawn, finisher: finisher, restart: restart, quick: quick,
    pause: pause, isPaused: isPaused, step: step,
    frameGate: frameGate, draw: draw, missingPoses: missingPoses,
    get hud() { return hud; }, set hud(v) { hud = !!v; }
  };
})();