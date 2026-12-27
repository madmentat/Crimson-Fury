'use strict';
/* =========================================================================
 * Crimson Fury — Stages: арены (сцены) из папки scenes/
 *
 * Каждая арена — это каталог scenes/<scene_id>/ с каталогом JSON и
 * послойными PNG (1920×1080):
 *   backdrop, celestial, clouds, far, mid, ground, weather, lighting,
 *   mist/particles (опционально) и props/*.png со слотами prop_slots.
 *
 * Модуль:
 *   1) грузит каталог арен (scenes/catalog.js или fetch),
 *   2) подгружает PNG-слои и кэширует их,
 *   3) рисует арену в координатах игрового холста 960×540
 *      (сцена 1920×1080 масштабируется в 0.5 и «прижимается» к полу),
 *   4) анимирует слои: облака (ветер), погода (снег/дождь/искры),
 *      мерцание освещения.
 *
 * Если изображений нет (headless-тесты, file:// без сервера) — draw()
 * возвращает false и вызывающий код рисует старый процедурный фон.
 * ========================================================================= */

MK.Stages = (function () {
  const SCENE_W = 1920, SCENE_H = 1080;
  const SCALE = 0.5;                    // 1920×1080 -> 960×540
  const LAYER_ORDER = ['backdrop', 'celestial', 'clouds', 'far', 'mid', 'ground'];
  /* Слои, которые «прижаты» к полу и должны быть сдвинуты вниз на Y_SHIFT,
     чтобы поверхность пола совпала с MK.GROUND (иначе бойцы висят в воздухе
     или проваливаются в пол). Небо (backdrop/celestial/clouds) и полноэкранные
     эффекты (weather/lighting) не сдвигаются. */
  const Y_SHIFT = 44;                   // (MK.GROUND 448) - (пол сцены 404)
  const SHIFTED_LAYERS = { far: 1, mid: 1, ground: 1 };

  let catalog = null;                   // массив описаний арен
  let loading = null;                   // промис загрузки каталога
  const images = new Map();             // 'scene_id/layer' -> HTMLImageElement
  const failed = new Set();             // пути, которые не загрузились
  let current = null;                   // активная арена (описание)
  let time = 0;                         // глобальное время анимации (сек)

  /* -------------------- загрузка каталога -------------------- */
  function parseCatalog(text) {
    // scenes/catalog.js — это «const scenes=[...]» или чистый JSON-массив
    const m = /const\s+scenes\s*=\s*/.exec(text);
    const json = m ? text.slice(m.index + m[0].length) : text;
    const arr = JSON.parse(json.replace(/;\s*$/, ''));
    return Array.isArray(arr) ? arr : [];
  }

  /* Синхронная проверка встроенных источников каталога. */
  function catalogSync() {
    if (catalog && catalog.length) return catalog;
    if (typeof MK.sceneCatalog !== 'undefined' && MK.sceneCatalog) {
      catalog = MK.sceneCatalog;
      return catalog;
    }
    if (typeof scenes !== 'undefined' && scenes && scenes.length) {
      catalog = scenes;
      return catalog;
    }
    return null;
  }

  function loadCatalog() {
    const sync = catalogSync();
    if (sync) return Promise.resolve(sync);
    if (loading) return loading;
    loading = new Promise(function (resolve) {
      // fetch (обычная страница по HTTP)
      if (typeof fetch === 'function') {
        fetch('scenes/catalog.js', { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (t) {
            try { catalog = t ? parseCatalog(t) : []; } catch (e) { catalog = []; }
            resolve(catalog);
          })
          .catch(function () { catalog = []; resolve(catalog); });
        return;
      }
      catalog = [];
      resolve(catalog);
    });
    return loading;
  }

  /* -------------------- загрузка изображения -------------------- */
  function loadImage(key, src) {
    if (images.has(key)) return images.get(key);
    if (failed.has(key)) return null;
    if (typeof Image === 'undefined') return null;
    const img = new Image();
    images.set(key, img);
    img.onload = function () { /* ok */ };
    img.onerror = function () { failed.add(key); images.delete(key); };
    img.src = src;
    return img;
  }

  function layerImage(sceneId, path) {
    if (!path) return null;
    const key = sceneId + '/' + path;
    const img = loadImage(key, 'scenes/' + sceneId + '/' + path);
    if (!img || !img.complete || !img.naturalWidth) return null;
    return img;
  }

  /* -------------------- выбор арены -------------------- */
  function list() {
    return catalogSync() || catalog || [];
  }

  function byId(id) {
    const arr = list();
    for (let i = 0; i < arr.length; i++) if (arr[i].scene_id === id) return arr[i];
    return null;
  }

  /* Ставит активную арену. force — пересоздать даже если та же. */
  function set(sceneId) {
    const s = byId(sceneId);
    current = s || null;
    if(s?.prop_slots?.[0]?.jitter && typeof StageAmbience!=='undefined'){
      current={...s,prop_slots:StageAmbience.arrange(s)};
    }
    return current;
  }

  function get() { return current; }

  /* -------------------- отрисовка -------------------- */
  function tile(ctx, img, x, y, repeatY, yShift) {
    // бесконечная горизонтальная прокрутка (сцена «seamless»)
    const dy0 = yShift || 0;
    let dx = Math.round(x) % SCENE_W;
    if (dx > 0) dx -= SCENE_W;
    // Обе копии должны иметь общее смещение, в том числе после полного оборота.
    if (repeatY) {
      y = Math.round(y) % SCENE_H;
      if (y > 0) y -= SCENE_H;
    }
    for (let k = 0; k < 2; k++) {
      const px = dx + k * SCENE_W;
      ctx.drawImage(img, px * SCALE, dy0 + y * SCALE, SCENE_W * SCALE, SCENE_H * SCALE);
      if (repeatY) {
        ctx.drawImage(img, px * SCALE, dy0 + (y + SCENE_H) * SCALE, SCENE_W * SCALE, SCENE_H * SCALE);
      }
    }
  }

  function drawLayer(ctx, scene, name, path, t) {
    const img = layerImage(scene.scene_id, path);
    if (!img) return false;
    const wp = scene.weather_params || {};
    const yShift = SHIFTED_LAYERS[name] ? (scene.layer_shift ?? Y_SHIFT) : 0;
    if (name === 'clouds') {
      // облака медленно плывут (ветер)
      tile(ctx, img, t * 11, 0, false, yShift);
    } else if (name === 'weather') {
      const type = wp.type;
      let vx = 0, vy = 0;
      if (type === 'rain') { vx = -230; vy = 610; }
      else if (type === 'snow') { vx = -16; vy = 82; }
      else { vx = 35; vy = -70; }                 // sparks
      if(wp.velocity) [vx,vy]=wp.velocity;
      if (wp.mist) {
        const mist = layerImage(scene.scene_id, wp.mist);
        if (mist) tile(ctx, mist, 0, 0, false, yShift);
      }
      const parts = layerImage(scene.scene_id, wp.particles) || img;
      tile(ctx, parts, vx * t, vy * t, true, yShift);
    } else if (name === 'lighting') {
      // мерцание: для «sparks» — резкое, иначе — плавное
      if (wp.type === 'sparks') {
        ctx.globalAlpha = 0.89 + 0.08 * Math.sin(16 * t) + 0.03 * Math.cos(23 * t);
      } else {
        ctx.globalAlpha = 0.94 + 0.06 * Math.sin(2.1 * t);
      }
      tile(ctx, img, 0, 0, false, yShift);
      ctx.globalAlpha = 1;
    } else {
      tile(ctx, img, 0, 0, false, yShift);
    }
    return true;
  }

  function drawProps(ctx, scene) {
    const shift = scene.layer_shift ?? Y_SHIFT;
    const slots = scene.prop_slots || [];
    /* Декорация стоит ПОЗАДИ яруса бойцов: нижняя точка пропа не опускается
       ниже линии «ноги бойцов − 12 px», иначе предметы выглядят стоящими на
       том же уровне, по которому ходят персонажи (и «спотыкаются» о них). */
    const ground = (typeof MK !== 'undefined' && MK.GROUND) || 448;
    const backLine = ground - 12;
    for (let i = 0; i < slots.length; i++) {
      const p = slots[i];
      const img = layerImage(scene.scene_id, p.prop);
      if (!img) continue;
      const ax = (p.anchor && p.anchor[0]) || 0;
      const ay = (p.anchor && p.anchor[1]) || 0;
      const scale = (p.scale || 1) * SCALE;
      const baseY = shift + p.y * SCALE;
      const lift = p.suspended ? 0 : Math.max(0, baseY - backLine);
      if(p.width && !p.suspended){
        ctx.save();
        ctx.fillStyle='rgba(25,24,29,.33)';
        ctx.beginPath();
        ctx.ellipse(p.x*SCALE,baseY-lift,p.width*.51,4,0,0,2*Math.PI);
        ctx.fill();
        ctx.restore();
      }
      ctx.drawImage(img,
        p.x*SCALE - ax*scale, baseY - lift - ay*scale,
        img.naturalWidth * scale, img.naturalHeight * scale);
    }
  }

  /* Рисует арену. Возвращает true, если нарисовал (есть хотя бы один слой). */
  // Positions in manifests are in source pixels; camera is in game pixels.
  function drawPanel(ctx, scene, panel, camera, t) {
    const shift = SHIFTED_LAYERS[panel.layer] ? (scene.layer_shift ?? Y_SHIFT) : 0;
    if (panel.layer === 'clouds') {
      const img = layerImage(scene.scene_id, panel.pieces[0].asset);
      if (!img) return false;
      tile(ctx, img, t * 11 - camera * panel.depth / SCALE, 0, false, shift);
      return true;
    }
    let drew = false;
    for (const piece of panel.pieces) {
      const left = Math.round(piece.x * SCALE - camera * panel.depth);
      const width = SCENE_W * SCALE;
      if (left + width <= 0 || left >= width) continue;
      const image = layerImage(scene.scene_id, piece.asset);
      if (!image) continue;
      ctx.save();
      ctx.translate(left + (piece.mirror ? width : 0), shift);
      if (piece.mirror) ctx.scale(-1, 1);
      ctx.drawImage(image, 0, 0, width, SCENE_H * SCALE);
      ctx.restore();
      drew = true;
    }
    return drew;
  }

  function draw(ctx, t, camera = 0) {
    const scene = current;
    if (!scene) return false;
    const timeSec = (typeof t === 'number') ? t : time;
    let drew = false;
    if (scene.panorama) {
      for (const panel of scene.panorama.panels) {
        if (drawPanel(ctx, scene, panel, camera, timeSec)) drew = true;
      }
    } else for (let i = 0; i < LAYER_ORDER.length; i++) {
      const name = LAYER_ORDER[i];
      const path = scene.layers && scene.layers[name];
      if (drawLayer(ctx, scene, name, path, timeSec)) drew = true;
    }
    const slots = (scene.panorama?.side_props || []).concat(scene.prop_slots || []);
    const visible = slots.map(p => ({...p, x:p.x-camera*(p.depth ?? 1)/SCALE}))
      .filter(p => p.x >= -180*p.scale && p.x <= SCENE_W+180*p.scale);
    if (scene.layers && scene.layers.props) drawProps(ctx, {...scene, prop_slots:visible});
    if (drew) {
      ctx.save();
      drawLayer(ctx, scene, 'weather', scene.layers.weather, timeSec);
      if (typeof StageAmbience !== 'undefined') {
        StageAmbience.draw(ctx, scene.scene_id, timeSec, scene.layer_shift ?? Y_SHIFT,
          scene.layers.props ? visible : [],0,camera);
      }
      drawLayer(ctx, scene, 'lighting', scene.layers.lighting, timeSec);
      ctx.restore();
    }
    return drew;
  }

  /* Тик анимации (вызывается каждый кадр из игрового цикла). */
  function step(dt) {
    time += (typeof dt === 'number' ? dt : 1 / 60);
  }

  function resetTime() { time = 0; }
  function getTime() { return time; }

  return {
    SCENE_W: SCENE_W,
    SCENE_H: SCENE_H,
    SCALE: SCALE,
    loadCatalog: loadCatalog,
    list: list,
    byId: byId,
    set: set,
    get: get,
    draw: draw,
    drawProps: drawProps,
    step: step,
    resetTime: resetTime,
    getTime: getTime,
    /* для тестов */
    _images: images,
    _failed: failed
  };
})();
