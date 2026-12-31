'use strict';
/* =========================================================================
 * Crimson Fury — ядро: константы, математика, аудио, ввод
 *   ввод: клавиатура P1 + P2 (одновременно) + два геймпада Gamepad API
 *   (первый подключённый — P1, второй — P2)
 *   ВАЖНО: клавиатура и геймпад НЕ исключают друг друга — состояния
 *   объединяются (OR) в tick(), а не перезаписываются.
 * ========================================================================= */
const MK = {};
MK.VERSION = '2.4.4';

/* ------------------------------ константы мира ------------------------------ */
MK.W = 960;
MK.H = 540;
MK.GROUND = 448;
MK.FLOOR_Y = 452;

/* ------------------------------ физика (стиль MK3) ------------------------------
 * Прыжок: vy = -JUMP_VY, гравитация тянет вниз. Воздушный контроль намеренно
 * слабый (MK.AIR_CONTROL): инерция прыжка сохраняется — как в MK3, где
 * направление задаётся В МОМЕНТЕ прыжка. */
MK.GRAVITY = 0.62;
MK.JUMP_VY = -12;
MK.LAND_LAG = 5;
MK.GETUP_TICKS = 20;
MK.JUMP_H_SPEED = 3.4;      // скорость прыжка в сторону (задаётся в момент прыжка)
MK.AIR_CONTROL = 0.45;      // множитель коррекции в воздухе (слабая инерция)
MK.AIR_MAX_SPEED = 4.2;
MK.FRICTION_AIR = 0.985;
MK.FRICTION_GROUND = 0.88;
MK.WALK_SPEED = 3.15;
MK.WALK_SPEED_BACK = 2.55;
MK.RUN_SPEED = 6.2;            // скорость бега (двойной тап вперёд)
MK.RUN_MAX_FRAMES = 40;        // максимум кадров непрерывного бега
MK.RUN_TAP_WINDOW = 14;        // окно между тапами для старта бега
MK.DBL_TAP_BUFFER = 16;        // окно «второго тапа вперёд»: буфер выкат-пинка
                               // (вперёд+вперёд+нога вниз, стиль MK3)
/* Стамина: бег тратит её, комбо-брейкер — главный защитный расход.
 * Запас восстанавливается только когда боец не бежит, с задержкой. */
MK.STAMINA_MAX = 100;
MK.RUN_MIN_STAMINA = 10;       // нельзя начать бег на последних каплях
MK.RUN_STAMINA_DRAIN = 1.0;    // за кадр бега (40 кадров ≈ 40 стамины)
MK.STAMINA_REGEN = 0.75;       // за кадр вне бега
MK.STAMINA_REGEN_DELAY = 24;   // кадров после последнего расхода
MK.BREAKER_COST = 50;          // комбо-брейкер стоит половину шкалы
MK.BREAKER_MIN_COMBO = 2;      // брейк доступен со второго удара серии
MK.BREAKER_INVULN = 24;        // кадров неуязвимости после брейка
/* Правила связок (комбо из трёх кнопок). Финальный удар комбо усилен
 * и ПРОБИВАЕТ блок: если защитник остался в блоке, он получает кропалику
 * плюс эту долю урона финального удара и сбивается в hitstun. Пока комбо
 * длится, защитник залипает в hitstun — выход только комбо-брейкер. */
MK.GUARD_BREAK_RATIO = 0.40;   // доля урона финального удара, проходящая сквозь блок
MK.COMBO_LOCK_MIN = 26;        // мин. hitstun внутри комбо — противник не шевельнётся между хитами
/* Броски. В точках pose указаны кадр, шаг бросающего, расстояние до
 * схваченного в долях суммы ширин бойцов и подъём над полом. */
MK.THROW_TRIP_TOTAL = 54;
MK.THROW_TRIP_RELEASE = 27;
MK.THROW_TOSS_TOTAL = 59;
MK.THROW_TOSS_RELEASE = 40;
MK.THROW_MOVES = {
  trip: {clip:'throw_trip', total:MK.THROW_TRIP_TOTAL, release:MK.THROW_TRIP_RELEASE,
    pose:[[0,0,null,0],[10,4,.46,0],[20,10,.39,0],[27,14,.62,5]],
    vx:5, vy:-4.8, down:13, impact:4},
  chest: {clip:'throw_chest', total:32, release:14,
    pose:[[0,0,null,0],[6,2,.48,0],[10,4,.43,0],[14,14,.57,3]],
    vx:8.1, vy:-3.3, down:12, impact:5},
  hip: {clip:'throw_hip', total:43, release:24,
    pose:[[0,0,null,0],[7,4,.46,0],[14,9,.27,20],[19,12,-.10,36],[24,12,-.6,18]],
    vx:-6.6, vy:2.5, down:18, impact:7},
  spearHook: {clip:'throw_spear',total:47,release:29,
    pose:[[0,0,null,0],[8,5,.50,0],[16,8,.35,18],[23,14,.01,53],[29,17,-.59,39]],
    vx:-6.8,vy:-5.5,down:18,impact:7},
  slam: {clip:'throw_slam', total:43, release:25,
    pose:[[0,0,null,0],[7,4,.44,0],[13,7,.37,22],[19,12,.31,65],[25,19,.66,33]],
    vx:3.4, vy:10.4, down:24, bounce:-3.6, impact:12},
  toss: {clip:'throw_shoulder', total:MK.THROW_TOSS_TOTAL, release:MK.THROW_TOSS_RELEASE,
    pose:[[0,0,null,0],[12,4,.45,0],[23,11,.34,15],[31,22,.03,50],[40,31,-.62,38]],
    vx:-6.5, vy:-9, down:12, impact:6, juggle:true}
};
/* Пост-нокаутная фаза Finish Him: время на подход и фаталити. */
MK.FINISH_WINDOW = 300;         // 5 секунд на добивание стоящего/коленопреклонённого
MK.FINISH_LIE_WINDOW = 90;      // лежачего добить нельзя — окно короче
MK.FINISH_RANGE_BONUS = 55;     // дистанция фаталити сверх минимальной дистанции тел
/* «На соплях»: последний удар может увести противника в минус не глубже
 * доли от урона самого мощного удара игры. Глубже — чистый нокаут:
 * фаза «Finish Him» не открывается, раунд завершается сразу. */
MK.FINISH_OVERKILL_RATIO = 0.20;
MK.FATALITY_DURATION = 110;     // длительность фаталити-анимации
MK.FATALITY_CUT_FRAME = 24;     // кадр отсечения головы (середина анимации finish)
MK.FATALITY_BLOOD_FRAMES = 55;  // сколько кадров бьёт кровавый/масляный фонтан
/* Персональная масса теперь раздельно определяет силу удара, инерцию
 * получателя и дальность подброса. Базовая формула сохранена, но у тяжёлых
 * бойцов верхняя граница выше, чтобы робот действительно продавливал бой. */
/* Урон через блок: намеренно крошечный, но он есть у каждого удара.
 * Для супера — на 1 HP больше; конкретный удар может задать chipDmg. */
MK.CHIP_DAMAGE = 1;
MK.CHIP_DAMAGE_SUPER = 2;
/* Пропорциональный масштаб урона ВСЕХ ударов: бои стали длиннее, KO
   наступает не с 8-10 чистых попаданий, а с 12-15. Применяется к итоговому
   урону в takeHit и к totalDmg в game.js (кровь/тряска остаются правдой). */
MK.DAMAGE_SCALE = 0.7;
/* Масса персонажа (относительная, 1.0 — средняя). Влияет на отброс от
 * ударов/блока, дальность бросков, урон, прыжок и распределение при
 * столкновении. Новые значения: Юми 0.62, Колян 1.35, Кенджи 1.25,
 * Робот 1.85. Робот — самый тяжёлый, Юми — самая лёгкая. */
MK.MASS_DEFAULT = 1;
MK.MASS_RATIO_MIN = 0.35;
MK.MASS_RATIO_MAX = 2.60;
MK.JUMP_INPUT_WINDOW = 10;  // буфер нажатия «вверх» перед приземлением
// World origin coincides with the left edge of the opening view.
MK.ARENA_MARGIN = 40;
MK.ARENA_EXTENSION = MK.W / 2;
MK.STAGE_LEFT = MK.ARENA_MARGIN - MK.ARENA_EXTENSION;
MK.STAGE_RIGHT = MK.W - MK.ARENA_MARGIN + MK.ARENA_EXTENSION;
MK.cameraFor = function (firstX, secondX) {
  const centre = (firstX + secondX) / 2 - MK.W / 2;
  return Math.max(-MK.ARENA_EXTENSION, Math.min(MK.ARENA_EXTENSION, centre));
};
MK.MAX_ROUND = 99;

/* ------------------------------ утилиты ------------------------------ */
MK.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
/* Импульс атакующего против сопротивления цели: тяжёлый бьёт дальше,
 * лёгкая цель отлетает дальше. Диапазон расширен: робот с массой 1.85
 * вышибает лёгкую Юми (0.62) почти втрое сильнее среднего бойца. */
MK.massRatio = function (attackerMass, targetMass) {
  const a = (attackerMass == null) ? MK.MASS_DEFAULT : attackerMass;
  const d = (targetMass == null) ? MK.MASS_DEFAULT : targetMass;
  if (d <= 0) return 1;
  return MK.clamp(Math.pow(a / d, 0.78), MK.MASS_RATIO_MIN, MK.MASS_RATIO_MAX);
};
/* Масса влияет на урон: тяжёлый боец бьёт ощутимо больнее.
 * Робот (1.85) получает ~1.35×, самурай (1.25) ~1.14×,
 * Колян (1.35) ~1.22×, Юми (0.62) ~0.86×. */
MK.damageScale = function (attackerMass) {
  const m = (attackerMass == null) ? MK.MASS_DEFAULT : attackerMass;
  return MK.clamp(0.72 + m * 0.34, 0.78, 1.40);
};
/* Дальность/высота подброса (апперкот, вертушка): зависит от массы
 * атакующего и цели. Степень 1.6 с низким нижним клампом даёт правило
 * «робот улетает только от самых массивных, и то недалеко»: Юми и
 * монах его едва качают, Колян подбрасывает, робот на робота —
 * полноценно. */
MK.launchScale = function (attackerMass, targetMass) {
  const a = (attackerMass == null) ? MK.MASS_DEFAULT : attackerMass;
  const d = (targetMass == null) ? MK.MASS_DEFAULT : targetMass;
  if (d <= 0) return 1;
  return MK.clamp(Math.pow(a / d, 1.6), 0.15, 1.80);
};
/* Прыжок зависит от массы: лёгкие прыгают выше/дальше, тяжёлые — ниже.
 * Юми (0.62) прыгает высоко, Робот (1.85) — тяжело и низко. */
MK.jumpVelocity = function (mass) {
  const m = (mass == null) ? MK.MASS_DEFAULT : mass;
  return MK.JUMP_VY * MK.clamp(1.28 - (m - 1) * 0.50, 0.52, 1.32);
};
MK.jumpHSpeed = function (mass) {
  const m = (mass == null) ? MK.MASS_DEFAULT : mass;
  return MK.JUMP_H_SPEED * MK.clamp(1.20 - (m - 1) * 0.40, 0.55, 1.28);
};
MK.gravityFor = function (mass) {
  const m = (mass == null) ? MK.MASS_DEFAULT : mass;
  // Тяжёлые быстрее падают (ощущение веса), лёгкие чуть "висят".
  return MK.GRAVITY * MK.clamp(0.80 + (m - 1) * 0.22, 0.74, 1.30);
};
MK.lerp = function (a, b, t) { return a + (b - a) * t; };
MK.rand = function (a, b) { return a + Math.random() * (b - a); };
MK.randi = function (a, b) { return Math.floor(MK.rand(a, b)); };
MK.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
MK.overlap = function (a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
};
MK.rects = function (x, y, w, h) { return { x: x, y: y, w: w, h: h }; };

/* ------------------------------ аудио (WebAudio) ------------------------------ */
MK.Audio = (function () {
  let ctx = null, master = null, gate = null, enabled = true, active = true;

  function pageAudible() {
    if (typeof document === 'undefined') return true;
    if (document.hidden) return false;
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) return false;
    return true;
  }

  function applyActiveState() {
    if (!ctx) return;
    const t = ctx.currentTime;
    try {
      if (gate) {
        gate.gain.cancelScheduledValues(t);
        gate.gain.setTargetAtTime(active ? 1 : 0, t, 0.008);
      }
      if (active) ctx.resume(); else ctx.suspend();
    } catch (e) { }
  }

  function setActive(next) {
    next = !!next;
    if (active === next) return;
    active = next;
    applyActiveState();
  }

  function refreshActive() { setActive(pageAudible()); }

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      gate = ctx.createGain();
      gate.gain.value = active ? 1 : 0;
      master.connect(gate); gate.connect(ctx.destination);
    } catch (e) { ctx = null; master = null; gate = null; }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!enabled || !active) return;
    const c = ensure(); if (!c) return;
    try {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, c.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), c.currentTime + dur);
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol), c.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      o.connect(g); g.connect(master);
      o.start(); o.stop(c.currentTime + dur + 0.02);
    } catch (e) { }
  }

  function noise(dur, vol, filterHz, type) {
    if (!enabled || !active) return;
    const c = ensure(); if (!c) return;
    try {
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource(); src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = type || 'bandpass';
      f.frequency.value = filterHz || 900;
      f.Q.value = 1.2;
      const g = c.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(master);
      src.start();
    } catch (e) { }
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    // Focus/blur change when the browser window changes; do not rely only on
    // document.hasFocus() because it can lag the blur event.
    window.addEventListener('focus', function () {
      if (typeof document === 'undefined' || !document.hidden) setActive(true);
    });
    window.addEventListener('blur', function () { setActive(false); });
    window.addEventListener('pageshow', refreshActive);
    window.addEventListener('pagehide', function () { setActive(false); });
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    // Tab switches and minimizing fire visibilitychange, not necessarily blur.
    document.addEventListener('visibilitychange', function () {
      refreshActive();
      if (!document.hidden) setTimeout(refreshActive, 0);
    });
  }
  refreshActive();

  return {
    resume: function () {
      refreshActive();
      if (!active) return;
      const c = ensure(); if (c && c.state === 'suspended') c.resume();
    },
    output: function () { return active && ensure() ? [ctx, master] : null; },
    setEnabled: function (v) { enabled = !!v; MK.Sound?.enabled(); },
    isEnabled: function () { return enabled; },
    isActive: function () { return active; },
    hit: function (heavy) { noise(0.09, heavy ? 0.55 : 0.35, heavy ? 420 : 1200, 'lowpass'); tone(heavy ? 120 : 220, 0.08, 'square', 0.25, heavy ? 60 : 140); },
    block: function () { noise(0.05, 0.3, 2600, 'highpass'); tone(760, 0.05, 'triangle', 0.18); },
    whiff: function () { noise(0.12, 0.16, 1800, 'bandpass'); },
    sniff: function () { noise(0.11, 0.17, 650, 'bandpass'); },
    zap: function () {
      noise(0.18, 0.38, 2900, 'bandpass');
      tone(185, 0.18, 'sawtooth', 0.17, 63);
    },
    jump: function () { tone(220, 0.12, 'triangle', 0.2, 460); },
    land: function () { noise(0.06, 0.3, 300, 'lowpass'); },
    throwSfx: function () { tone(300, 0.2, 'sawtooth', 0.22, 90); noise(0.2, 0.25, 500, 'lowpass'); },
    splat: function () { noise(0.35, 0.7, 220, 'lowpass'); tone(90, 0.3, 'sine', 0.3, 40); },
    gore: function () { noise(0.5, 0.85, 180, 'lowpass'); tone(70, 0.55, 'sawtooth', 0.35, 30); },
    superReady: function () { tone(520, 0.1, 'square', 0.16); setTimeout(function () { tone(780, 0.14, 'square', 0.16); }, 90); },
    breaker: function () {
      tone(660, 0.08, 'square', 0.22, 990);
      setTimeout(function () { tone(990, 0.12, 'square', 0.18, 1320); }, 70);
      noise(0.16, 0.22, 2400, 'highpass');
    },
    announce: function () { tone(180, 0.5, 'sawtooth', 0.22, 90); },
    ui: function () { tone(900, 0.05, 'square', 0.14); },
    finisher: function () {
      tone(160, 0.9, 'sawtooth', 0.28, 60);
      setTimeout(function () { noise(0.7, 0.8, 150, 'lowpass'); }, 120);
    }
  };
})();

/* ------------------------------ ВВОД ------------------------------ */
MK.Input = (function () {
  /* Действия игрока */
  const ACTIONS = ['left', 'right', 'up', 'down', 'armHi', 'armLo', 'legHi', 'legLo',
    'lshift1', 'lshift2', 'rshift1', 'weapon', 'breaker', 'throw',
    'throwForward', 'throwOver', 'super'];

  function blank() {
    const o = {};
    for (let i = 0; i < ACTIONS.length; i++) o[ACTIONS[i]] = false;
    return o;
  }

  /* Раскладка P1 по умолчанию (можно переопределить через меню).
     Стрелки добавлены, чтобы подсказки меню «W/S или стрелки — выбор»
     были правдой.
     Броски разведены по двум клавишам (как L2/R2 на геймпаде):
       Space  = throwForward  — бросок ВПЕРЁД
       Semicolon+Space = бросок ЧЕРЕЗ СЕБЯ: weapon + throwForward
     Semicolon — модификатор оружия (удерживайте + удар), R — брейкер. */
  const DEFAULT_MAP_P1 = {
    KeyW: 'up', KeyA: 'left', KeyS: 'down', KeyD: 'right',
    ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right',
    KeyI: 'armHi', KeyO: 'legHi',
    KeyK: 'armLo', KeyL: 'legLo',
    KeyU: 'lshift1', KeyJ: 'lshift2',
    KeyP: 'rshift1', Semicolon: 'weapon', KeyR: 'breaker',
    Space: 'throwForward', KeyV: 'throwOver',
    Enter: 'super'
  };

  /* Раскладка P2 (режим «2 игрока»): стрелки + Numpad.
     Для ноутбуков без Numpad добавлены запасные клавиши (M/N/B , . /). */
  const DEFAULT_MAP_P2 = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    Numpad1: 'armLo', Numpad2: 'rshift1', Numpad3: 'armHi',
    Numpad4: 'legLo', Numpad5: 'legHi', Numpad6: 'lshift2',
    Numpad7: 'lshift1', Numpad8: 'weapon', Numpad9: 'breaker',
    Numpad0: 'throwForward', ShiftRight: 'throwForward',
    NumpadEnter: 'super', ControlRight: 'super',
    /* запасные варианты без Numpad */
    Comma: 'armLo', Period: 'rshift1', Slash: 'armHi',
    KeyM: 'legLo', KeyN: 'legHi', KeyB: 'lshift2',
    KeyH: 'weapon', KeyG: 'breaker',
    KeyV: 'throwOver'
  };

  /* Активные раскладки (могут быть изменены пользователем) */
  let MAP_P1 = Object.assign({}, DEFAULT_MAP_P1);
  let MAP_P2 = Object.assign({}, DEFAULT_MAP_P2);

  /* Состояние клавиатуры — отдельно от игрового state.
     state обновляется только в tick(), поэтому нажатия между кадрами
     не теряются (sticky страхует даже тапы внутри одного кадра). */
  const kb = { p1: blank(), p2: blank() };
  const sticky = { p1: blank(), p2: blank() };

  const state = { p1: blank(), p2: blank() };
  const prev = { p1: blank(), p2: blank() };
  const pressedThisFrame = { p1: blank(), p2: blank() };

  /* ----------------- клавиатура ----------------- */
  const keys = Object.create(null);
  const PREVENT = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Semicolon', 'Backspace'];

  window.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    keys[e.code] = true;
    MK.Audio.resume();
    let a = MAP_P1[e.code];
    if (a) { kb.p1[a] = true; sticky.p1[a] = true; }
    a = MAP_P2[e.code];
    if (a) { kb.p2[a] = true; sticky.p2[a] = true; }
    if (PREVENT.indexOf(e.code) >= 0 && e.preventDefault) e.preventDefault();
  });

  window.addEventListener('keyup', function (e) {
    keys[e.code] = false;
    let a = MAP_P1[e.code];
    if (a) kb.p1[a] = false;
    a = MAP_P2[e.code];
    if (a) kb.p2[a] = false;
  });

  window.addEventListener('blur', function () {
    for (const k in keys) keys[k] = false;
    for (let i = 0; i < ACTIONS.length; i++) {
      kb.p1[ACTIONS[i]] = false; kb.p2[ACTIONS[i]] = false;
      sticky.p1[ACTIONS[i]] = false; sticky.p2[ACTIONS[i]] = false;
    }
  });

  /* ----------------- геймпад (DualSense / DS4 / Standard PS) ----------------- */
  const padState = {
    connected: false, id: '', index: null, vib: null,
    p2Connected: false, p2Id: '', p2Index: null, vib2: null,
    count: 0, list: [],
    supported: (typeof navigator !== 'undefined' && 'getGamepads' in navigator)
  };

  function connectedGamepads() {
    if (!padState.supported) return [];
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { }
    const out = [];
    const seenPad = new Set();
    const seenIndex = new Set();
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad || !pad.connected) continue;
      /* Один и тот же объект/индекс не должен считаться двумя падами:
         некоторые драйверы/клиенты отдают дубли в массиве GamepadList. */
      if (seenPad.has(pad)) continue;
      seenPad.add(pad);
      if (pad.index != null) {
        if (seenIndex.has(pad.index)) continue;
        seenIndex.add(pad.index);
      }
      out.push({ pad: pad, slot: i });
    }
    /* Первый подключённый (по индексу Gamepad API) — игрок 1,
       второй — игрок 2. */
    out.sort(function (a, b) {
      const ai = a.pad.index == null ? a.slot : a.pad.index;
      const bi = b.pad.index == null ? b.slot : b.pad.index;
      return ai - bi;
    });
    return out.map(function (x) { return x.pad; });
  }

  function pollGamepads() {
    const pads = connectedGamepads();
    const p1 = pads[0] || null;
    const p2 = pads[1] || null;
    const prevConnected = padState.connected;
    padState.connected = !!p1;
    padState.id = p1 ? (p1.id || '') : '';
    padState.index = p1 ? p1.index : null;
    padState.vib = p1;
    padState.p2Connected = !!p2;
    padState.p2Id = p2 ? (p2.id || '') : '';
    padState.p2Index = p2 ? p2.index : null;
    padState.vib2 = p2;
    padState.count = pads.length;
    padState.list = pads.map(function (pad, n) {
      let active = false;
      if (pad.buttons) {
        for (let i = 0; i < pad.buttons.length; i++) {
          const b = pad.buttons[i];
          if (b && (typeof b === 'object' ? (b.pressed || b.value > 0.5) : b > 0.5)) { active = true; break; }
        }
      }
      if (!active && pad.axes) {
        for (let i = 0; i < pad.axes.length; i++) {
          if (Math.abs(pad.axes[i] || 0) > 0.65) { active = true; break; }
        }
      }
      return {
        index: pad.index == null ? n : pad.index,
        id: pad.id || '',
        mapping: pad.mapping || '',
        role: n === 0 ? 'P1' : (n === 1 ? 'P2' : '—'),
        active: active
      };
    });
    if (padState.connected !== prevConnected && MK.Input.onPadChange) {
      MK.Input.onPadChange(padState.connected, padState.id);
    }
    return pads;
  }

  function pollGamepad() {
    return pollGamepads()[0] || null;
  }

  function axis(pad, i) {
    const v = (pad.axes && pad.axes[i]) || 0;
    return Math.abs(v) > 0.35 ? v : 0;
  }
  function btn(pad, i) {
    const b = pad.buttons && pad.buttons[i];
    if (!b) return false;
    if (typeof b === 'object') return !!(b.pressed || b.value > 0.5);
    return b > 0.5;
  }

  /* Кнопки геймпада → действия. Каждый пад пишется в свою маску
     (padActions для P1, padActions2 для P2; НЕ в state!), чтобы не затирать
     клавиатуру.
     DualSense/DS4 Standard Gamepad mapping:
       □(2)=armHi  рука вверх: прямой / вниз+□ — апперкот
       ✕(0)=armLo  рука вперёд / удар в корпус
       △(3)=legHi  нога вверх
       ◯(1)=legLo  нога вперёд / подсечка
       L1(4)=weapon — удерживайте + □/✕/△/◯ = удар оружием
       R1(5)=rshift1 — средний удар рукой; назад+R1 = обратный удар
       L1+R1 = комбо-брейкер (в hitstun, тратит стамину)
              и супер-приём (вне hitstun, когда шкала полна)
       L2(6)=бросок ЧЕРЕЗ СЕБЯ, R2(7)=бросок ВПЕРЁД
       Share(8)=lshift2 (удар ногой с разворота)
       Options/Menu(9)=меню, PS/Home(16)=меню
       R3(11)=super (альтернатива L1+R1), L3(10)=сброс боя
       ✕(0)=подтвердить, ◯(1)=назад в меню (padBack)
       D-pad: up(12) down(13) left(14) right(15)
  */
  const padActions = blank();
  const padActions2 = blank();
  /* Служебные кнопки геймпада — не действия игрока: меню и сброс боя.
     padMenuBtns — общий набор: Menu/Reset с любого геймпада, Back — только
     с первого (иначе ◯ второго игрока, он же legLo, выходил бы из меню).
     padMenuBtnsP2 хранит сырые сервисные кнопки второго геймпада для
     отдельного Back при выборе второго бойца. */
  const PAD_ACTIONS = ['padMenu', 'padReset', 'padBack'];
  const padMenuBtns = { padMenu: false, padReset: false, padBack: false };
  const padMenuBtnsP2 = { padMenu: false, padReset: false, padBack: false };
  const padPrev = { padMenu: false, padReset: false, padBack: false };
  const padPrevP2 = { padMenu: false, padReset: false, padBack: false };
  const padPressedThisFrame = { padMenu: false, padReset: false, padBack: false };
  const padPressedP2 = { padMenu: false, padReset: false, padBack: false };

  function fillPadActions(pad, out) {
    for (let i = 0; i < ACTIONS.length; i++) out[ACTIONS[i]] = false;
    if (!pad) return false;
    // левый стик / D-pad — направление
    const axL = axis(pad, 0), ayL = axis(pad, 1);
    const dpadL = btn(pad, 14), dpadR = btn(pad, 15);
    const dpadU = btn(pad, 12), dpadD = btn(pad, 13);

    out.left = (axL < 0) || dpadL;
    out.right = (axL > 0) || dpadR;
    out.up = (ayL < 0) || dpadU;
    out.down = (ayL > 0) || dpadD;

    // кнопки ударов. Standard mapping: 2 = левая (□), 3 = верхняя (△).
    out.armHi = btn(pad, 2);   // □ — рука вверх: прямой / апперкот
    out.armLo = btn(pad, 0);   // ✕ — рукой вперёд
    out.legHi = btn(pad, 3);   // △ — нога вверх
    out.legLo = btn(pad, 1);   // ◯ — ногой вперёд

    // оружие, средний удар и брейкер
    out.weapon = btn(pad, 4);         // L1 — модификатор оружия
    out.rshift1 = btn(pad, 5);        // R1 — средний удар рукой
    out.breaker = out.weapon && out.rshift1;

    // броски: две разные кнопки = два разных броска
    out.throwOver = btn(pad, 6);    // L2 — бросок через себя
    out.throwForward = btn(pad, 7); // R2 — бросок вперёд

    // прочие
    /* Супер-приём: R3 или L1+R1 одновременно («два шифта» — удобно и
       логично). В hitstun то же сочетание остаётся брейкером: он проверяется
       в fighter.js раньше и по стамине. */
    out.super = btn(pad, 11) || (btn(pad, 4) && btn(pad, 5));
    out.lshift2 = btn(pad, 8); // Share — удар ногой с разворота
    return true;
  }

  function readGamepads() {
    const pads = pollGamepads();
    const p1 = pads[0] || null;
    const p2 = pads[1] || null;
    fillPadActions(p1, padActions);
    fillPadActions(p2, padActions2);

    const s1m = p1 ? (btn(p1, 9) || btn(p1, 16)) : false;
    const s1r = p1 ? (btn(p1, 10) && !s1m) : false;
    const s1b = p1 ? btn(p1, 1) : false;
    const s2m = p2 ? (btn(p2, 9) || btn(p2, 16)) : false;
    const s2r = p2 ? (btn(p2, 10) && !s2m) : false;
    const s2b = p2 ? btn(p2, 1) : false;

    padMenuBtns.padMenu = s1m || s2m;
    padMenuBtns.padReset = (s1r || s2r) && !padMenuBtns.padMenu;
    padMenuBtns.padBack = s1b;
    padMenuBtnsP2.padMenu = s2m;
    padMenuBtnsP2.padReset = s2r;
    padMenuBtnsP2.padBack = s2b;
    return { p1: !!p1, p2: !!p2 };
  }

  function readGamepad() {
    return readGamepads().p1;
  }

  /* Edge-детект + объединение клавиатура/геймпады.
     Клавиатура и геймпады работают ОДНОВРЕМЕННО (OR), а не перезаписывают
     друг друга: раньше readGamepad() сбрасывал state.p1 каждый кадр,
     из-за чего при подключённом геймпаде клавиатура полностью глохла.

     throw и throwForward/throwOver — «родственные» действия: если сжато
     и то и другое (например клавиатура «пробел» + геймпад «L2»),
     приоритет у более конкретного (throwForward/throwOver), чтобы
     бросок не срабатывал дважды. */
  function tick() {
    readGamepads();
    for (let i = 0; i < ACTIONS.length; i++) {
      const a = ACTIONS[i];
      const v1 = !!(kb.p1[a] || sticky.p1[a] || padActions[a]);
      const v2 = !!(kb.p2[a] || sticky.p2[a] || padActions2[a]);
      state.p1[a] = v1;
      state.p2[a] = v2;
      sticky.p1[a] = false;
      sticky.p2[a] = false;
      pressedThisFrame.p1[a] = state.p1[a] && !prev.p1[a];
      pressedThisFrame.p2[a] = state.p2[a] && !prev.p2[a];
      prev.p1[a] = state.p1[a];
      prev.p2[a] = state.p2[a];
    }
    /* Разведение бросков: «пробел» (throw) не должен срабатывать,
       если в этом же кадре нажата конкретная кнопка броска (L2/R2). */
    if (state.p1.throwForward || state.p1.throwOver) state.p1.throw = false;
    if (state.p2.throwForward || state.p2.throwOver) state.p2.throw = false;
    pressedThisFrame.p1.throw = state.p1.throw && !prev.p1.throw;
    pressedThisFrame.p2.throw = state.p2.throw && !prev.p2.throw;
    prev.p1.throw = state.p1.throw;
    prev.p2.throw = state.p2.throw;
    /* Сервисные кнопки (меню/назад/сброс) — свои edge-детекторы. */
    for (let i = 0; i < PAD_ACTIONS.length; i++) {
      const a = PAD_ACTIONS[i];
      const now = !!padMenuBtns[a];
      padPressedThisFrame[a] = now && !padPrev[a];
      padPrev[a] = now;
      const now2 = !!padMenuBtnsP2[a];
      padPressedP2[a] = now2 && !padPrevP2[a];
      padPrevP2[a] = now2;
    }
  }

  /* Модификатор броска: «; + пробел» = бросок ЧЕРЕЗ СЕБЯ.
     Смотрим именно клавиатуру: на DualSense броски уже разведены
     по L2/R2, и удержание L1 (оружие) не должно превращать R2 в бросок. */
  function throwModifier(playerKey) {
    const kbState = playerKey === 'p2' ? kb.p2 : kb.p1;
    return !!(kbState && kbState.weapon);
  }

  /* API для изменения раскладки */
  function setKeyBinding(action, keyCode) {
    // удалить старые привязки к этому действию
    for (const code in MAP_P1) {
      if (MAP_P1[code] === action) delete MAP_P1[code];
    }
    // добавить новую
    MAP_P1[keyCode] = action;
  }

  function getKeyBinding(action) {
    for (const code in MAP_P1) {
      if (MAP_P1[code] === action) return code;
    }
    return null;
  }

  function resetBindings() {
    MAP_P1 = Object.assign({}, DEFAULT_MAP_P1);
    MAP_P2 = Object.assign({}, DEFAULT_MAP_P2);
  }

  function getCurrentBindings() {
    return Object.assign({}, MAP_P1);
  }

  function getP2Bindings() {
    return Object.assign({}, MAP_P2);
  }

  return {
    state: state,
    pressed: pressedThisFrame,
    ACTIONS: ACTIONS,
    pollGamepad: pollGamepad,
    pollGamepads: pollGamepads,
    readGamepad: readGamepad,
    tick: tick,
    padState: padState,
    /* служебные кнопки геймпада (throwForward/throwOver/padMenu/padReset) */
    padButtons: padMenuBtns,
    padPressed: padPressedThisFrame,
    padButtonsP2: padMenuBtnsP2,
    padPressedP2: padPressedP2,
    PAD_ACTIONS: PAD_ACTIONS,
    throwModifier: throwModifier,
    onPadChange: null,
    isKeyDown: function (code) { return !!keys[code]; },
    setKeyBinding: setKeyBinding,
    getKeyBinding: getKeyBinding,
    resetBindings: resetBindings,
    getCurrentBindings: getCurrentBindings,
    getP2Bindings: getP2Bindings,
    applyKeymapOverride: function(override) {
      if (!override) return;
      MAP_P1 = Object.assign({}, DEFAULT_MAP_P1);
      for (const code in override) { MAP_P1[code] = override[code]; }
    }
  };
})();

/* Вибрация DualSense / DS4 */
MK.vibrate = function (playerKey, ms, strong, weak) {
  const pad = playerKey === 'p2' ? MK.Input.padState.vib2 : MK.Input.padState.vib;
  if (!pad) return;
  const dur = Math.max(40, ms || 120);
  try {
    if (pad.vibrationActuator && pad.vibrationActuator.playEffect) {
      pad.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0, duration: dur,
        weakMagnitude: MK.clamp(weak == null ? 0.5 : weak, 0, 1),
        strongMagnitude: MK.clamp(strong == null ? 0.6 : strong, 0, 1)
      });
      return;
    }
    if (pad.hapticActuators && pad.hapticActuators[0] && pad.hapticActuators[0].pulse) {
      pad.hapticActuators[0].pulse(MK.clamp(strong == null ? 0.6 : strong, 0, 1), dur);
    }
  } catch (e) { }
};

/* ------------------------------ описание атаки ------------------------------ */
MK.isCrouching = f => f.state === 'crouch' || (f.state === 'attack' &&
  (f.currentAttack?.crouching || (f.currentAttack?.heightRange === 'low' && !f.currentAttack.standingKick)));

function Atk(def) {
  return Object.assign({
    name: '?', dmg: 8, startup: 6, active: 4, recovery: 10,
    hitstun: 18, blockstun: 10, pushX: 4, pushY: 0,
    launch: 0, sfx: 'hit',
    heightRange: 'mid',
    boxX: 0, boxY: 0, boxW: 0, boxH: 0,
    hitbox: null,
    cancelInto: [],
    chainInto: [],
    chipDmg: 0,
    knockdown: false,      // сбивает с ног (подсечка/подкат)
    sweep: false,          // флаг для анимации падения от подсечки
    slide: false,
    staminaCost: 0,
    weapon: false,
    grabRange: 0,
    grabHold: 0,
    isSuper: false,
    superDmg: 0,
    projectile: false,
    projectileSpeed: 0,
    projectileStyle: '',
    fullScreen: false,
    invuln: false,
    moveX: 0,
    onHit: null,
    whiffRecovery: false
  }, def);
}
