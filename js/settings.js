'use strict';
/* =========================================================================
 * Crimson Fury — Настройки: качество, разрешение, звук, управление.
 * Сохраняются в localStorage. Подхватываются другими модулями при старте.
 *
 * Качество графики — это в первую очередь плотность пикселей canvas:
 *   low    — 0.75× DPR (экономия трафика/производительности, мылит);
 *   medium — 1× DPR;
 *   high   — полный DPR устройства (чётко как на ПК, «идентично»).
 * На планшете именно high даёт картинку как на ПК.
 * ========================================================================= */

MK.Settings = (function () {
  const KEY = 'crimsonFury.settings';

  /* ---- дефолты ---- */
  const DEFAULTS = {
    quality: 'high',          // 'low' | 'medium' | 'high'
    resolution: 'native',     // 'native' | '720' | '1080' | '1440'
    fullscreen: false,
    music: true,
    calls: true,
    voices: true,
    /* Кровавые пятна на теле/полу (js/bloodfx.js). Отключаются в настройках. */
    blood: true,
    /* управление — переопределения клавиш P1 (key → action) */
    keymapP1: null            // null = использовать дефолт из core.js
  };

  let current = Object.assign({}, DEFAULTS);

  /* ---- загрузка / сохранение ---- */
  function weakDevice() {
    if (typeof navigator === 'undefined') return false;
    const hc = navigator.hardwareConcurrency || 8;
    const ua = navigator.userAgent || '';
    /* iPadOS 13+ выдаёт Macintosh UA: определяем по тач-точкам. */
    const ipad = /Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1;
    return hc <= 4 || ipad || /Android|iPhone|iPod|Mobile/i.test(ua);
  }

  function load() {
    let hadQuality = false;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        hadQuality = !!d.quality;
        Object.assign(current, d);
      }
    } catch (e) { /* повреждённые данные — используем дефолты */ }
    /* Слабый клиент (планшет/телефон): при 2× DPR качество high съедает
     * fillrate и картинка дёргается. До явного выбора пользователя — medium. */
    if (!hadQuality && weakDevice()) current.quality = 'medium';
    return current;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(current)); } catch (e) { }
  }

  function get(k) { return current[k]; }

  function set(k, v) {
    current[k] = v;
    save();
    applyOne(k);
  }

  function reset() {
    current = Object.assign({}, DEFAULTS);
    save();
    applyAll();
  }

  /* ---- разрешение ---- */
  const RES_OPTIONS = [
    { id: 'native', label: 'Авто (окно)', w: 0, h: 0 },
    { id: '720',    label: '1280×720',   w: 1280, h: 720 },
    { id: '1080',   label: '1920×1080',  w: 1920, h: 1080 },
    { id: '1440',   label: '2560×1440',  w: 2560, h: 1440 }
  ];

  function getResolution(id) {
    return RES_OPTIONS.find(r => r.id === id) || RES_OPTIONS[0];
  }

  /* ---- качество ---- */
  const QUALITY_OPTIONS = [
    { id: 'low',    label: 'Низкое' },
    { id: 'medium', label: 'Среднее' },
    { id: 'high',   label: 'Высокое' }
  ];

  /* ---- применение к рантайму ---- */
  /* Целевой backing для «Авто (окно)»: размер окна с учётом плотности
   * экрана и качества. Без window (headless-тесты) — дефолт 960×540. */
  function nativeBacking() {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    const q = current.quality === 'low' ? 0.75 : 1;
    const w = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 960;
    const h = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 540;
    /* Canvas-backing делается прямоугольником 16:9, вписанным в экран:
       буфер всегда пропорционален миру игры, поэтому картинка не сжимается
       и по краям экрана не остаются неровные «обрезки» (на планшете в
       полноэкранном режиме сверху висела серая полоса от старого кадра). */
    const cw = Math.min(w, h * 16 / 9);
    const ch = cw * 9 / 16;
    const density=Math.min(dpr*q,1920/cw);
    return [Math.round(cw*density),Math.round(ch*density)];
  }

  function applyResolution() {
    const res = getResolution(current.resolution);
    let canvas = null;
    try { canvas = document.getElementById('gameCanvas'); } catch (e) { }
    if (canvas && canvas.style) {
      if (res.w > 0) {
        /* Фиксированное разрешение: задаём CSS-размер. */
        canvas.style.width = res.w + 'px';
        canvas.style.height = res.h + 'px';
      } else {
        /* Авто: CSS-размер = 16:9 прямоугольник, вписанный в окно, НЕЗАВИСИМО
           от backing-store. Иначе элемент следовал за атрибутами canvas
           (width:auto), а governor уменьшал буфер до 0.62× — канвас сжимался
           вместе с буфером и в полноэкранном режиме оставались поля. */
        const w = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 960;
        const h = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 540;
        const cw = Math.min(w, h * 16 / 9);
        const ch = cw * 9 / 16;
        canvas.style.width = Math.round(cw) + 'px';
        canvas.style.height = Math.round(ch) + 'px';
      }
    }
    if (MK.Renderer && MK.Renderer.resize) {
      const nb = res.w > 0 ? [res.w, res.h] : nativeBacking();
      MK.Renderer.resize(nb[0], nb[1]);
    }
  }

  function applyQuality() {
    if (MK.Renderer && MK.Renderer.setQuality) {
      MK.Renderer.setQuality(current.quality);
    }
    if (MK.Effects && MK.Effects.setQuality) {
      MK.Effects.setQuality(current.quality);
    }
  }

  function applyAudio() {
    if (MK.Sound) {
      MK.Sound.setSetting('music', current.music);
      MK.Sound.setSetting('calls', current.calls);
      MK.Sound.setSetting('fighters', current.voices);
    }
  }

  function applyKeymap() {
    if (MK.Input && MK.Input.applyKeymapOverride && current.keymapP1) {
      MK.Input.applyKeymapOverride(current.keymapP1);
    }
  }

  function applyFullscreen() {
    const container = document.getElementById('gameContainer');
    if (!container) return;
    try {
      if (current.fullscreen && !document.fullscreenElement) {
        if (container.requestFullscreen) container.requestFullscreen();
      } else if (!current.fullscreen && document.fullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen();
      }
    } catch (e) { }
  }

  function applyOne(k) {
    if (k === 'quality') applyQuality();
    else if (k === 'resolution') applyResolution();
    else if (k === 'music' || k === 'calls' || k === 'voices') applyAudio();
    else if (k === 'fullscreen') applyFullscreen();
    else if (k === 'blood') applyBlood();
    else if (k === 'keymapP1') applyKeymap();
  }

  function applyBlood() {
    if (MK.BloodFX && MK.BloodFX.setEnabled) MK.BloodFX.setEnabled(current.blood);
  }

  function applyAll() {
    applyResolution();
    applyQuality();
    applyAudio();
    applyKeymap();
    applyBlood();
  }

  /* Синхронизация флага fullscreen при внешнем выходе (Esc в браузере). */
  function watchFullscreen() {
    if (typeof document === 'undefined') return;
    document.addEventListener('fullscreenchange', function () {
      const isFs = !!document.fullscreenElement;
      if (isFs !== current.fullscreen) {
        current.fullscreen = isFs;
        save();
      }
      /* Размер окна изменился — пересчитываем плотность холста. */
      applyResolution();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', function () {
        if (current.resolution === 'native') applyResolution();
      });
    }
  }

  /* Инициализация при загрузке скрипта */
  load();
  watchFullscreen();

  return {
    DEFAULTS: DEFAULTS,
    RES_OPTIONS: RES_OPTIONS,
    QUALITY_OPTIONS: QUALITY_OPTIONS,
    load: load,
    save: save,
    get: get,
    set: set,
    reset: reset,
    getResolution: getResolution,
    applyResolution: applyResolution,
    applyQuality: applyQuality,
    applyAudio: applyAudio,
    applyKeymap: applyKeymap,
    applyFullscreen: applyFullscreen,
    applyAll: applyAll
  };
})();
