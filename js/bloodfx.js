'use strict';
/* =========================================================================
 * Crimson Fury — BloodFX: кровавые пятна.
 *
 * Два вида пятен:
 *   1. На теле бойца — accumulates с каждого попадания. Пятно на ОДЕЖДЕ
 *      рисуется тёмным (почти чёрно-красным), на КОЖЕ — красным. Тип
 *      определяется один раз при появлении пятна: спрайт idle-кадра
 *      бойца скэплируется на пиксели, кожа Classified по тону.
 *   2. На полу — лужи/брызги там, где бойца «хорошо опиздюливали»
 *      (сильные попадания и фаталити). Живут до конца раунда:
 *      очищаются MK.BloodFX.reset() из resetFighters().
 *
 * Всё отключается настройкой «КРОВАВЫЕ ПЯТНА» (settings.js: blood) —
 * при выключении пятна не копятся и не рисуются.
 * Headless-safe: без document/canvas маски не строятся, пятна по
 * умолчанию тёмные.
 * ========================================================================= */

MK.BloodFX = (function () {
  let enabled = true;

  /* Пятна на теле: fighter -> [{u,v,rx,ry,rot,kind,alpha,seed}]
     u,v — нормализованные координаты относительно тела: u∈[-0.55,0.55]
     (0 — центр), v — высота от ног вверх в долях bodyH. */
  const stains = new Map();
  /* Пятна на полу (мировые координаты): [{x,y,rx,ry,rot,alpha,seed,pool}] */
  const ground = [];
  /* Маски «кожа/одежда» по персонажам: charId -> {cols,rows,grid,imgW,imgH} */
  const masks = new Map();

  const MAX_STAINS = 24;
  const MAX_GROUND = 36;

  function setEnabled(v) {
    enabled = !!v;
    if (!enabled) { stains.clear(); ground.length = 0; }
  }
  function isEnabled() { return enabled; }
  function reset() { stains.clear(); ground.length = 0; }

  /* Детерминированный псевдослучай из seed — пятна не «мерцают» между
     кадрами и одинаковы при одинаковой истории боёв. */
  function rnd(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /* -------------------- маска «кожа/одежда» -------------------- */
  /* Рисуем idle-кадр спрайта в offscreen canvas и классифицируем
     пиксели: кожные тона -> skin. Сетка cols×rows по всему изображению. */
  function isSkinTone(r, g, b, a) {
    if (a < 40) return false;
    if (r < 110 || r > 252) return false;
    if (g < 55 || b < 35) return false;
    if (r <= g * 1.06) return false;      // кожа всегда краснее зелёного
    if (r - g > 115) return false;        // не алый/кровь
    if (g < b * 0.85) return false;       // не синий/серый
    return true;
  }

  function buildMask(charId) {
    if (masks.has(charId)) return masks.get(charId);
    let mask = null;
    try {
      if (typeof document === 'undefined' || !MK.Sprites || !MK.Sprites.packs) throw 0;
      const pack = MK.Sprites.packs.get(charId);
      if (!pack || !pack.data || !pack.images) throw 0;
      const img = pack.images.idle;
      if (!img || !img.complete) throw 0;
      const cols = 32, rows = 48;
      const cv = document.createElement('canvas');
      cv.width = img.width; cv.height = img.height;
      const c2 = cv.getContext('2d');
      c2.drawImage(img, 0, 0);
      const data = c2.getImageData(0, 0, img.width, img.height).data;
      const grid = new Uint8Array(cols * rows);
      const cw = img.width / cols, chh = img.height / rows;
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          let skin = 0, tot = 0;
          const x0 = Math.floor(gx * cw), x1 = Math.min(img.width, Math.floor((gx + 1) * cw));
          const y0 = Math.floor(gy * chh), y1 = Math.min(img.height, Math.floor((gy + 1) * chh));
          for (let y = y0; y < y1; y += 3) {
            for (let x = x0; x < x1; x += 3) {
              const i = (y * img.width + x) * 4;
              tot++;
              if (isSkinTone(data[i], data[i + 1], data[i + 2], data[i + 3])) skin++;
            }
          }
          if (tot > 0 && skin / tot > 0.35) grid[gy * cols + gx] = 1;
        }
      }
      mask = { cols, rows, grid, imgW: img.width, imgH: img.height };
    } catch (e) { mask = null; }
    masks.set(charId, mask);
    return mask;
  }

  /* Тип пятна: 'red' на коже, 'dark' на одежде (и всегда — у роботов-масел). */
  function stainKind(f, u, v) {
    if (f.char && f.char.oil) return 'dark';
    const mask = buildMask(f.char.id);
    if (!mask) return 'dark';
    try {
      const scale = (f.char.bodyH || 120) / (MK.Sprites.packs.get(f.char.id).data.height);
      const ix = u * (f.char.bodyH || 120) / scale;
      const iy = -v * (f.char.bodyH || 120) / scale;
      const gx = clamp(Math.floor(ix / mask.imgW * mask.cols), 0, mask.cols - 1);
      const gy = clamp(Math.floor(iy / mask.imgH * mask.rows), 0, mask.rows - 1);
      /* iy отрицательна (вниз от origins)... спрайт рисуется так, что
         ноги у origin: пиксельный y растёт вниз от верха картинки, а
         v — вверх от ног. Верх картинки соответствует v≈1. */
      const gyf = clamp(mask.rows - 1 - gy, 0, mask.rows - 1);
      return mask.grid[gyf * mask.cols + gx] ? 'red' : 'dark';
    } catch (e) { return 'dark'; }
  }

  /* -------------------- накопление пятен -------------------- */
  function addStain(f, u, v, size, alpha) {
    let arr = stains.get(f);
    if (!arr) { arr = []; stains.set(f, arr); }
    const seed = arr.length * 7.13 + f.x * 0.017 + (f.char.bodyH || 120);
    arr.push({
      u: clamp(u, -0.4, 0.4), v: clamp(v, 0.04, 0.98),
      rx: size * (0.7 + rnd(seed) * 0.6),
      ry: size * (0.5 + rnd(seed + 1) * 0.5),
      rot: rnd(seed + 2) * Math.PI,
      kind: stainKind(f, u, v),
      alpha: alpha,
      seed: seed
    });
    while (arr.length > MAX_STAINS) arr.shift();
  }

  function addGroundStain(x, intensity, big) {
    const seed = ground.length * 3.71 + x * 0.021;
    const size = (big ? 26 : 9) + intensity * (big ? 1.6 : 0.5) + rnd(seed) * 6;
    ground.push({
      x: x + (rnd(seed + 3) - 0.5) * 40,
      y: MK.GROUND + 8 + rnd(seed + 4) * 46,
      rx: size, ry: size * 0.3,
      rot: 0,
      alpha: big ? 0.55 : 0.3 + rnd(seed + 5) * 0.2,
      seed: seed,
      pool: !!big
    });
    while (ground.length > MAX_GROUND) ground.shift();
  }

  /* Вызов с каждого попадания (из game.js после addBlood). */
  function hit(f, intensity, worldX, worldY) {
    if (!enabled || !f || !f.char) return;
    const bodyH = f.char.bodyH || 120, bodyW = f.char.bodyW || 56;
    const u = (worldX - f.x) / bodyW;
    const v = (f.y - worldY) / bodyH;
    if (!Number.isFinite(u) || !Number.isFinite(v)) return;
    const n = intensity > 18 ? 3 : intensity > 10 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const s = 2.5 + intensity * 0.22 + rnd(f.x + i * 13.7) * 2;
      addStain(f, u + (rnd(i * 5.1 + f.x) - 0.5) * 0.16,
        v + (rnd(i * 9.3 + f.x) - 0.5) * 0.12, s, 0.34 + rnd(i * 3.7) * 0.2);
    }
    /* Сильный удар — брызги на пол там, где стоит бойец. */
    if (intensity >= 12 || rnd(f.x * 0.37 + intensity) < 0.3) {
      addGroundStain(f.x, intensity, false);
    }
  }

  /* Фаталити: много пятен на теле + лужа на полу. */
  function burst(f) {
    if (!enabled || !f || !f.char) return;
    for (let i = 0; i < 9; i++) {
      addStain(f, (rnd(i * 11.3) - 0.5) * 0.9, 0.1 + rnd(i * 7.9) * 0.85,
        5 + rnd(i * 5.7) * 6, 0.4 + rnd(i * 2.3) * 0.2);
    }
    addGroundStain(f.x, 20, true);
    addGroundStain(f.x, 14, true);
  }

  /* -------------------- отрисовка -------------------- */
  function blob(ctx, x, y, rx, ry, rot, fill, seed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    /* Пара капель-спутников — пятно не выглядит идеальным овалом. */
    for (let i = 0; i < 2; i++) {
      const a = rnd(seed + i * 17.3) * Math.PI * 2;
      const d = rx * (0.55 + rnd(seed + i * 5.9) * 0.45);
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d * 0.7,
        rx * 0.18 * (0.6 + rnd(seed + i * 3.1)), ry * 0.18, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFighterStains(ctx, f) {
    if (!enabled || !f) return;
    const arr = stains.get(f);
    if (!arr || !arr.length) return;
    const bodyH = f.char.bodyH || 120, bodyW = f.char.bodyW || 56;
    for (const s of arr) {
      const fill = s.kind === 'red'
        ? 'rgba(168,22,28,' + s.alpha.toFixed(3) + ')'
        : 'rgba(42,12,16,' + s.alpha.toFixed(3) + ')';
      blob(ctx, f.x + s.u * bodyW, f.y - s.v * bodyH,
        s.rx, s.ry, s.rot, fill, s.seed);
    }
  }

  /* Неровный контур лужи: замкнутый путь с шумом по радиусу и плавными
     изгибами — края не как у циркуля, пятно живое. */
  function poolPath(ctx, rx, ry, seed) {
    const N = 10;
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      const k = 0.72 + rnd(seed + i * 3.7) * 0.55;
      pts.push([Math.cos(a) * rx * k, Math.sin(a) * ry * k]);
    }
    ctx.beginPath();
    ctx.moveTo((pts[N - 1][0] + pts[0][0]) / 2, (pts[N - 1][1] + pts[0][1]) / 2);
    for (let i = 0; i < N; i++) {
      const p = pts[i], q = pts[(i + 1) % N];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.closePath();
  }

  function drawGround(ctx) {
    if (!enabled || !ground.length) return;
    for (const s of ground) {
      /* Лужи темнее брызг: свежая кровь на камне читается тёмно-бордовой. */
      const fill = s.pool
        ? 'rgba(56,7,11,' + s.alpha.toFixed(3) + ')'
        : 'rgba(86,10,14,' + s.alpha.toFixed(3) + ')';
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.fillStyle = fill;
      poolPath(ctx, s.rx, s.ry, s.seed);
      ctx.fill();
      /* Капли-потёки у кромки — лужа не ограничена одним контуром. */
      for (let i = 0; i < 3; i++) {
        const a = rnd(s.seed + i * 17.3) * Math.PI * 2;
        const d = s.rx * (0.9 + rnd(s.seed + i * 5.9) * 0.6);
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d * 0.6,
          s.rx * 0.14 * (0.6 + rnd(s.seed + i * 3.1)), s.ry * 0.16, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  return {
    setEnabled: setEnabled, isEnabled: isEnabled, reset: reset,
    hit: hit, burst: burst,
    drawFighterStains: drawFighterStains, drawGround: drawGround,
    /* Отладка/тесты: сколько пятен сейчас на поле и на теле бойца. */
    groundCount: function () { return ground.length; },
    stainCount: function (f) { const a = stains.get(f); return a ? a.length : 0; }
  };
})();
