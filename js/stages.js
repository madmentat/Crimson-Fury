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
  const webStages = globalThis.CrimsonAssets?.stages;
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
    const img = loadImage(key, webStages?.[sceneId]?.[path] || 'scenes/' + key);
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
    if(current?.scene_id !== s?.scene_id) baked.clear();
    current = s || null;
    if(s?.prop_slots?.[0]?.jitter && typeof StageAmbience!=='undefined'){
      current={...s,prop_slots:StageAmbience.arrange(s)};
    }
    return current;
  }

  function get() { return current; }

  function assetPaths(scene) {
    if (!scene) return [];
    const layers=scene.layers || {}, weather=scene.weather_params || {};
    const panels=scene.panorama?.panels.flatMap(panel=>panel.pieces.map(piece=>piece.asset));
    const props=[...(scene.prop_slots||[]),...(scene.panorama?.side_props||[])];
    return [...new Set([
      ...(panels || LAYER_ORDER.map(name=>layers[name])),
      layers.weather,layers.lighting,weather.mist,weather.particles,
      ...props.map(slot=>slot.prop),
      ...Object.values(scene.ritual?.actors||{}).map(rig=>rig.asset)
    ].filter(Boolean))];
  }

  function preload(scene, onReady, signal) {
    const files = assetPaths(scene);
    let next = 0;
    async function worker() {
      while (next < files.length && !signal?.aborted) {
        const path = files[next++];
        const key = scene.scene_id + '/' + path;
        failed.delete(key);
        const image = loadImage(key, webStages?.[scene.scene_id]?.[path] || 'scenes/' + key);
        try {
          await image.decode();
        } catch (error) {
          if (images.get(key)===image) images.delete(key);
          throw error;
        }
        onReady?.();
      }
    }
    return Promise.all(Array.from({length:Math.min(5,files.length)},worker));
  }

  function retain(sceneId) {
    for (const key of images.keys()) if (!key.startsWith(sceneId+'/')) images.delete(key);
    for (const key of failed) if (!key.startsWith(sceneId+'/')) failed.delete(key);
  }

  function warm() {
    if (!current || !transformNow()) return;
    const canvas = document.createElement('canvas');
    canvas.width = MK.W;
    canvas.height = MK.H;
    draw(canvas.getContext('2d'),0,0,0);
  }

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
  function panelBob(panel,t) {
    return panel.bob ? Math.sin(t*(panel.bobRate ?? 1.23))*panel.bob*SCALE : 0;
  }

  function drawPanel(ctx, scene, panel, camera, t) {
    if (transformNow()) return drawPanelBaked(ctx, scene, panel, camera, t);
    const shift = (SHIFTED_LAYERS[panel.layer] ? (scene.layer_shift ?? Y_SHIFT) : 0) +
      panelBob(panel,t);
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

  /* Запекаем фон в координатах игры. DPR и смена качества влияют только
     на вывод, поэтому не приходится пересобирать широкие панели в бою. */
  const baked = new Map();
  let noBake = false;                 // отладка: принудительный прямой путь
  function transformNow() {
    if (noBake) return null;
    if (typeof MK === 'undefined' || !MK.Renderer || !MK.Renderer.getTransform) return null;
    /* Headless-тесты дают document без createElement — там остаёмся на
       прямом пути отрисовки (он и так работает с нулевыми картинками). */
    if (typeof document === 'undefined' || !document.createElement) return null;
    const tr = MK.Renderer.getTransform();
    if (!tr || !tr.bw || !tr.bh) return null;
    return tr;
  }
  function makeBaked(scene, tag, paint) {
    const tr = transformNow();
    if (!tr) return null;
    const key = scene.scene_id + '|' + tag;
    let cv = baked.get(key);
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = MK.W;
    cv.height = MK.H;
    const bc = cv.getContext('2d');
    /* paint возвращает false, пока картинки слоя не дочитаны: пустой
       canvas в кэш не кладём, иначе арена останется пустой навсегда. */
    if (paint(bc) === false) return null;
    baked.set(key, cv);
    return cv;
  }
  /* Широкое полотно покрывает [x0..x0+w]×[y0..y0+h].
   * Панели шире вида, потому что камера сдвигает
   * слой на -camera*depth (|camera|<=480, depth<=1), а облака/погода кроме
   * того зациклены со смещением (-960..0]×(-540..0] мир. юнитов: блит покрывает
   * вид при ЛЮБОМ смещении из этого диапазона. Блейз по (off+x0, offY+y0). */
  function bakeWide(scene, tag, x0, y0, w, h, paint) {
    const tr = transformNow();
    if (!tr) return null;
    const key = 'wide|' + scene.scene_id + '|' + tag;
    let cv = baked.get(key);
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const bc = cv.getContext('2d');
    bc.translate(-x0,-y0);
    if (paint(bc) === false) return null;
    baked.set(key, cv);
    return cv;
  }
  function blit(ctx, cv, dx, dy) {
    ctx.drawImage(cv,Math.round(dx),Math.round(dy));
  }
  function wrapShift(v, span) {
    let d = Math.round(v) % span;
    if (d > 0) d -= span;
    return d;
  }

  function draw(ctx, t, camera = 0, roundElapsed) {
    const scene = current;
    if (!scene) return false;
    const timeSec = (typeof t === 'number') ? t : time;
    const bakedOk = !!transformNow();
    let drew = false;
    if (scene.panorama) {
      const ritual = scene.ritual;
      const drawRitual = (panel, pass) => {
        if (typeof StageAmbience === 'undefined') return;
        const performers = {};
        for (const [name, rig] of Object.entries(ritual.actors || {})) {
          performers[name] = {rig, image:layerImage(scene.scene_id, rig.asset)};
        }
        ctx.save();
        ctx.scale(SCALE, SCALE);
        StageAmbience.ritual(ctx, roundElapsed ?? timeSec, ritual,
          Math.round(-camera * panel.depth) / SCALE, performers, pass);
        ctx.restore();
      };
      for (const panel of scene.panorama.panels) {
        if (panel.layer === ritual?.bowlLayer) drawRitual(panel, 'offerings');
        if (panel.layer === ritual?.frontLayer) drawRitual(panel, 'terrace');
        if (drawPanel(ctx, scene, panel, camera, timeSec)) {
          drew = true;
          if (typeof StageAmbience !== 'undefined') {
            StageAmbience.drawLayer?.(ctx,scene.scene_id,panel.layer,timeSec,camera);
          }
          if (panel.layer === ritual?.layer) drawRitual(panel, ritual.frontLayer ? 'back' : 'all');
        }
        if (panel.layer === ritual?.frontLayer) drawRitual(panel, 'front');
        if (panel.layer === ritual?.baseLayer) drawRitual(panel, 'base');
      }
    } else if (bakedOk) {
      drew = drawBaked(ctx, scene, timeSec, camera);
    } else for (let i = 0; i < LAYER_ORDER.length; i++) {
      const name = LAYER_ORDER[i];
      const path = scene.layers && scene.layers[name];
      if (drawLayer(ctx, scene, name, path, timeSec)) drew = true;
    }
    const slots = (scene.panorama?.side_props || []).concat(scene.prop_slots || []);
    const visible = slots.map(p => ({...p, x:p.x-camera*(p.depth ?? 1)/SCALE}))
      .filter(p => p.x >= -180*p.scale && p.x <= SCENE_W+180*p.scale);
    /* В запечённом пути пропа уже нарисован внутри drawBaked — здесь только
       для панорамных арен и headless-фолбэка. */
    if (scene.layers && scene.layers.props && (scene.panorama || !bakedOk))
      drawProps(ctx, {...scene, prop_slots:visible});
    if (drew && (scene.panorama || !bakedOk)) {
      ctx.save();
      if (bakedOk) {
        bakedWeather(ctx, scene, timeSec);
        if (typeof StageAmbience !== 'undefined')
          StageAmbience.draw(ctx, scene.scene_id, timeSec, scene.layer_shift ?? Y_SHIFT,
            scene.layers.props ? visible : [], 0, camera);
        bakedLighting(ctx, scene, timeSec);
      } else {
        drawLayer(ctx, scene, 'weather', scene.layers.weather, timeSec);
        if (typeof StageAmbience !== 'undefined')
          StageAmbience.draw(ctx, scene.scene_id, timeSec, scene.layer_shift ?? Y_SHIFT,
            scene.layers.props ? visible : [], 0, camera);
        drawLayer(ctx, scene, 'lighting', scene.layers.lighting, timeSec);
      }
      ctx.restore();
    }
    return drew;
  }

  /* Погода из кэша: туман статичен (канва вида, блит в 0,0), частицы — широкое
   * полотно 2× выше вида: смещение wrapShift(v*t, 1920/1080 СЦЕНОВЫХ)*SCALE
   * ∈ (-960..0]×(-540..0] мир. юнитов, как у оригинального tile() с двумя
   * копиями по каждой оси. Без этого полотно вида уходило за экран и до
   * половины времени дождя/снега просто не было видно. */
  function bakedWeather(ctx, scene, timeSec) {
    const wp = scene.weather_params || {};
    const layers = scene.layers || {};
    if (wp.mist) {
      const mist = makeBaked(scene, 'mist', bc => {
        const img = layerImage(scene.scene_id, wp.mist);
        if (!img) return false;
        tile(bc, img, 0, 0, false, 0);
        return true;
      });
      if (mist) blit(ctx, mist, 0, 0);
    }
    if (!layers.weather) return;
    const img = layerImage(scene.scene_id, layers.weather);
    if (!img) return;
    /* Оригинал берёт wp.particles, иначе сам слой; ждём дочитку обоих. */
    let parts = img;
    if (wp.particles) {
      parts = layerImage(scene.scene_id, wp.particles);
      if (!parts) return;
    }
    const wx = bakeWide(scene, 'weather', -960, 0, 2880, 1080, bc => {
      const width = SCENE_W * SCALE, height = SCENE_H * SCALE;
      for (let ix = 0; ix < 3; ix++)
        for (let iy = 0; iy < 2; iy++)
          bc.drawImage(parts, -960 + ix * width, iy * height, width, height);
      return true;
    });
    if (!wx) return;
    let vx = 0, vy = 0;
    if (wp.type === 'rain') { vx = -230; vy = 610; }
    else if (wp.type === 'snow') { vx = -16; vy = 82; }
    else { vx = 35; vy = -70; }
    if (wp.velocity) [vx, vy] = wp.velocity;
    const ox = wrapShift(vx * timeSec, SCENE_W) * SCALE;
    const oy = wrapShift(vy * timeSec, SCENE_H) * SCALE;
    blit(ctx, wx, ox - 960, oy);
  }

  /* Свет из кэша: мерцание — globalAlpha поверх запечённого слоя. */
  function bakedLighting(ctx, scene, timeSec) {
    const wp = scene.weather_params || {};
    const layers = scene.layers || {};
    if (!layers.lighting) return;
    const light = makeBaked(scene, 'lighting', bc => {
      const img = layerImage(scene.scene_id, layers.lighting);
      if (!img) return false;
      tile(bc, img, 0, 0, false, 0);
      return true;
    });
    if (!light) return;
    ctx.globalAlpha = wp.type === 'sparks'
      ? 0.89 + 0.08 * Math.sin(16 * timeSec) + 0.03 * Math.cos(23 * timeSec)
      : 0.94 + 0.06 * Math.sin(2.1 * timeSec);
    blit(ctx, light, 0, 0);
    ctx.globalAlpha = 1;
  }

  /* Панель панорамы из широкого кэша: содержимое (все куски панели) запекается
   * один раз, в кадре — один блит со смещением параллакса. Канва шире вида на
   * запас по смещению камеры (±480×depth) и центрируется так же, как рендерер.
   * Облака запечатаны точно по тайлу (-960..1920) и зациклены: смещение
   * wrapShift(...)*SCALE ∈ (-960..0] мир. юнитов (оригинальный tile() тоже
   * зациклен по 1920 СЦЕНОВЫХ юнитов = 960 мир., множитель SCALE обязателен). */
  function drawPanelBaked(ctx, scene, panel, camera, t) {
    const tr = transformNow();
    if (!tr) return false;
    /* Пока хоть один кусок панели не дочитан — не рисуем и не кэшируем.
       incomplete-картинка иначе молча рисуется пустой и пустой bake
       остаётся в кэше навсегда: небо арены остаётся прозрачным. */
    const imgs = [];
    for (const piece of panel.pieces) {
      const image = layerImage(scene.scene_id, piece.asset);
      if (!image || !image.complete || !image.naturalWidth) return false;
      imgs.push(image);
    }
    const shift = SHIFTED_LAYERS[panel.layer] ? (scene.layer_shift ?? Y_SHIFT) : 0;
    const isClouds = panel.layer === 'clouds';
    const ext = isClouds ? 960 : 512;
    const x0 = -ext, w = 960 + 2 * ext;
    const cv = bakeWide(scene, 'panel|' + (panel.layer || ''), x0, 0, w, 540, bc => {
      const width = SCENE_W * SCALE;
      for (let i = 0; i < panel.pieces.length; i++) {
        const piece = panel.pieces[i];
        const left = Math.round(piece.x * SCALE);
        bc.save();
        bc.translate(left + (piece.mirror ? width : 0), shift);
        if (piece.mirror) bc.scale(-1, 1);
        bc.drawImage(imgs[i], 0, 0, width, SCENE_H * SCALE);
        bc.restore();
      }
      return true;
    });
    if (!cv) return false;
    const off = isClouds
      ? wrapShift(t * 11 - camera * panel.depth / SCALE, SCENE_W) * SCALE
      : -camera * panel.depth;
    blit(ctx, cv, off + x0, panelBob(panel,t));
    return true;
  }

  /* Путь с запечёнными слоями (не-панорамные сцены): порядок и формулы
     мерцания — как в LAYER_ORDER-цикле плюс weather/ambience/lighting. */
  function drawBaked(ctx, scene, timeSec, camera) {
    const layers = scene.layers || {};
    const shift = scene.layer_shift ?? Y_SHIFT;
    let drew = false;
    const back = makeBaked(scene, 'back', bc => {
      for (const name of ['backdrop', 'celestial']) {
        if (!layers[name]) continue;
        const img = layerImage(scene.scene_id, layers[name]);
        if (!img) return false;
        tile(bc, img, 0, 0, false, 0);
      }
      return true;
    });
    if (back) { blit(ctx, back, 0, 0); drew = true; }
    const clouds = layers.clouds ? bakeWide(scene, 'clouds', -960, 0, 2880, 540, bc => {
      const img = layerImage(scene.scene_id, layers.clouds);
      if (!img) return false;
      const width = SCENE_W * SCALE;
      for (let i = 0; i < 3; i++)
        bc.drawImage(img, -960 + i * width, 0, width, SCENE_H * SCALE);
      return true;
    }) : null;
    if (clouds) {
      blit(ctx, clouds, wrapShift(timeSec * 11, SCENE_W) * SCALE - 960, 0);
      drew = true;
    }
    const front = makeBaked(scene, 'front', bc => {
      for (const name of ['far', 'mid', 'ground']) {
        if (!layers[name]) continue;
        const img = layerImage(scene.scene_id, layers[name]);
        if (!img) return false;
        tile(bc, img, 0, 0, false, SHIFTED_LAYERS[name] ? shift : 0);
      }
      return true;
    });
    if (front) { blit(ctx, front, 0, 0); drew = true; }
    const slots = (scene.panorama?.side_props || []).concat(scene.prop_slots || []);
    const visible = slots.map(p => ({...p, x:p.x-camera*(p.depth ?? 1)/SCALE}))
      .filter(p => p.x >= -180*p.scale && p.x <= SCENE_W+180*p.scale);
    if (layers.props) drawProps(ctx, {...scene, prop_slots:visible});
    bakedWeather(ctx, scene, timeSec);
    if (typeof StageAmbience !== 'undefined')
      StageAmbience.draw(ctx, scene.scene_id, timeSec, shift, layers.props ? visible : [], 0, camera);
    bakedLighting(ctx, scene, timeSec);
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
    preload: preload,
    preloadCount: scene=>assetPaths(scene).length,
    retain: retain,
    warm: warm,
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
    _failed: failed,
    setNoBake: function (v) { noBake = !!v; }
  };
})();
