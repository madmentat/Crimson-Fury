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
  /* Пятна на ТЕЛЕ пока не рисуются: эллипс-наклейка не даёт нужного
     вида. Идея сохранена — позже сделаем отдельные слои спрайтов по
     маскам (одежда/кожа) и вернём BODY_VISIBLE = true. Лужи и кляксы
     на полу работают всегда. */
  const BODY_VISIBLE = false;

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
      MK.Sprites.blitImage(c2, img, 0, 0);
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
          if (tot > 0 && skin / tot > 0.28) grid[gy * cols + gx] = 1;
        }
      }
      mask = { cols, rows, grid, imgW: img.width, imgH: img.height };
    } catch (e) { mask = null; }
    masks.set(charId, mask);
    return mask;
  }

  /* Тип пятна: 'red' на коже, 'dark' на одежде (и всегда — у роботов-масел).
     Маска строится в пикселях изображения idle-кадра; координата тела
     (u,v: u — доля bodyW от центра, v — доля bodyH от ног) переводится
     в пиксели спрайта через тот же масштаб и anchor, что и в Sprites.draw:
       ix = u*bodyW/scale + anchor[0],  iy = anchor[1] - v*bodyH/scale. */
  function stainKind(f, u, v) {
    if (f.char && f.char.oil) return 'dark';
    const mask = buildMask(f.char.id);
    if (!mask) return 'dark';
    try {
      const pack = MK.Sprites.packs.get(f.char.id);
      const bodyW = f.char.bodyW || 56, bodyH = f.char.bodyH || 120;
      const scale = bodyH / pack.data.height;
      const ax = pack.data.anchor[0], ay = pack.data.anchor[1];
      const ix = u * bodyW / scale + ax;
      const iy = ay - v * bodyH / scale;
      const gx = clamp(Math.floor(ix / mask.imgW * mask.cols), 0, mask.cols - 1);
      const gy = clamp(Math.floor(iy / mask.imgH * mask.rows), 0, mask.rows - 1);
      const idx = (a, b) => b * mask.cols + a;
      /* Соседский bias: лицо пёстрое (тени, волосы) — одиночная клетка
         может быть тенью; если кожа есть у двух соседей, это кожа. */
      let nb = 0;
      if (gx > 0 && mask.grid[idx(gx - 1, gy)]) nb++;
      if (gx < mask.cols - 1 && mask.grid[idx(gx + 1, gy)]) nb++;
      if (gy > 0 && mask.grid[idx(gx, gy - 1)]) nb++;
      if (gy < mask.rows - 1 && mask.grid[idx(gx, gy + 1)]) nb++;
      return (mask.grid[idx(gx, gy)] || nb >= 2) ? 'red' : 'dark';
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

  function addGroundStain(x, intensity, big, kind) {
    const seed = ground.length * 3.71 + x * 0.021;
    const size = (big ? 26 : 9) + intensity * (big ? 1.6 : 0.5) + rnd(seed) * 6;
    ground.push({
      x: x + (rnd(seed + 3) - 0.5) * 40,
      y: MK.GROUND + 8 + rnd(seed + 4) * 46,
      rx: size, ry: size * 0.3,
      rot: 0,
      alpha: big ? 0.55 : 0.3 + rnd(seed + 5) * 0.2,
      seed: seed,
      pool: !!big,
      /* 'oil' — чёрное масло у роботов, 'blood' — тёмно-бордовая кровь. */
      kind: kind === 'oil' ? 'oil' : 'blood'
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
        v + (rnd(i * 9.3 + f.x) - 0.5) * 0.12, s, 0.5 + rnd(i * 3.7) * 0.25);
    }
    /* Сильный удар — брызги на пол там, где стоит бойец. */
    if (intensity >= 12 || rnd(f.x * 0.37 + intensity) < 0.3) {
      addGroundStain(f.x, intensity, false, f.char.oil ? 'oil' : 'blood');
    }
  }

  /* Фаталити: много пятен на теле + лужа на полу. */
  function burst(f) {
    if (!enabled || !f || !f.char) return;
    for (let i = 0; i < 9; i++) {
      addStain(f, (rnd(i * 11.3) - 0.5) * 0.9, 0.1 + rnd(i * 7.9) * 0.85,
        5 + rnd(i * 5.7) * 6, 0.55 + rnd(i * 2.3) * 0.25);
    }
    const gk = f.char.oil ? 'oil' : 'blood';
    addGroundStain(f.x, 20, true, gk);
    addGroundStain(f.x, 14, true, gk);
  }

  /* -------------------- отрисовка -------------------- */
  /* -------------------- отрисовка пятен на теле -------------------- */
  /* Пятна рисуются в offscreen и прирезаются силуэтом спрайта
     (source-atop): кровь ложится НА персонажа, а не парит вокруг него
     поверх фона. Вид: сгусток из мелких неровных бликов + суженный потёк
     вниз — как впитавшаяся кровь, а не наклейка-эллипс. */
  let oc = null, ocx = null;
  function offscreen() {
    if (typeof document === 'undefined' || !document.createElement) return null;
    if (!oc) { oc = document.createElement('canvas'); ocx = oc.getContext('2d'); }
    return oc;
  }

  function splat(c, x, y, r, fill, seed) {
    c.fillStyle = fill;
    for (let i = 0; i < 5; i++) {
      const a = rnd(seed + i * 17.3) * Math.PI * 2;
      const d = r * (0.15 + rnd(seed + i * 5.9) * 0.75);
      const rr = r * (0.28 + rnd(seed + i * 3.1) * 0.4);
      c.beginPath();
      c.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8,
        rr, rr * (0.6 + rnd(seed + i * 9.7) * 0.5), a, 0, Math.PI * 2);
      c.fill();
    }
    /* Потёк: суженная полоса вниз от сгустка. */
    c.beginPath();
    c.moveTo(x - r * 0.18, y);
    c.quadraticCurveTo(x - r * 0.05, y + r * 1.6, x - r * 0.02, y + r * 2.6);
    c.lineTo(x + r * 0.16, y + r * 2.4);
    c.quadraticCurveTo(x + r * 0.2, y + r * 1.2, x + r * 0.2, y);
    c.closePath();
    c.fill();
  }

  function drawFighterStains(ctx, f, tick, position=f, subtick=0) {
    if (!enabled || !BODY_VISIBLE || !f || !f.char) return;
    if (MK.Effects?.hasSkeleton?.(f)) return;
    const arr = stains.get(f);
    if (!arr || !arr.length) return;
    const bodyH = f.char.bodyH || 120, bodyW = f.char.bodyW || 56;
    const tr = (MK.Renderer && MK.Renderer.getTransform) ? MK.Renderer.getTransform() : null;
    /* На тёмной одежде пятно должно читаться: насыщенный тёмно-
       вишнёвый, а не чёрный; на коже — яркий красный. */
    const fillOf = s => s.kind === 'red'
      ? 'rgba(186,28,34,' + s.alpha.toFixed(3) + ')'
      : 'rgba(84,14,20,' + s.alpha.toFixed(3) + ')';
    /* Headless / нет рантайм-трансформа: прямой рисунок без маски. */
    if (!tr || !offscreen() || typeof MK.Sprites === 'undefined' || !MK.Sprites.draw) {
      for (const s of arr) {
        splat(ctx, position.x + s.u * bodyW, position.y - s.v * bodyH, s.rx * 2.2, fillOf(s), s.seed);
      }
      return;
    }
    /* Okno вокруг бойца в мировых координатах; oc в пикселях устройства. */
    const bw = bodyW * 2.4, bh = bodyH * 1.9;
    const x0 = position.x - bw / 2, y0 = position.y - bh + bodyH * 0.35;
    const wpx = Math.max(1, Math.ceil(bw * tr.s)), hpx = Math.max(1, Math.ceil(bh * tr.s));
    if (oc.width < wpx || oc.height < hpx) {
      oc.width = Math.max(oc.width, wpx);
      oc.height = Math.max(oc.height, hpx);
    }
    ocx.setTransform(1, 0, 0, 1, 0, 0);
    ocx.clearRect(0, 0, wpx, hpx);
    ocx.setTransform(tr.s, 0, 0, tr.s, -x0 * tr.s, -y0 * tr.s);
    /* Тот же порядок, что в Renderer.drawFighter: translate к бойцу +
       scale по facing, и только потом Sprites.draw — иначе спрайт в
       offscreen зеркалит относительно экрана и source-atop режет не то.
       Пятна рисуются в ЛОКАЛЬНЫХ координатах того же трансформа, чтобы
       зеркалиться вместе со спрайтом. */
    ocx.save();
    ocx.translate(position.x, position.y);
    if (f.facing === -1) ocx.scale(-1, 1);
    MK.Sprites.draw(ocx, f, tick || 0, false, subtick);
    ocx.globalCompositeOperation = 'source-atop';
    for (const s of arr) {
      /* Локальный x: мировой сдвиг = facing * localX, значит localX =
         facing * s.u*bodyW — пятно остаётся на точке мирового удара,
         но режется силуэтом того же спрайта. */
      splat(ocx, f.facing * s.u * bodyW, -s.v * bodyH, s.rx * 2.2, fillOf(s), s.seed);
    }
    ocx.globalCompositeOperation = 'source-over';
    ocx.restore();
    ctx.drawImage(oc, 0, 0, wpx, hpx, x0, y0, bw, bh);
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
      /* Кровь темнее брызг не бывает: лужа тёмно-бордовая, брызги ярче.
         Масло у роботов — чёрное: на светлом камне альфу поднимаем,
         иначе чёрный с alpha 0.4 читается серым. */
      const oil = s.kind === 'oil';
      const alpha = oil ? Math.min(0.8, s.alpha + 0.22) : s.alpha;
      const fill = s.pool
        ? (oil ? 'rgba(12,12,14,' : 'rgba(56,7,11,') + alpha.toFixed(3) + ')'
        : (oil ? 'rgba(22,22,25,' : 'rgba(86,10,14,') + alpha.toFixed(3) + ')';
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
    hit: hit, burst: burst, addGroundStain: addGroundStain,
    drawFighterStains: drawFighterStains, drawGround: drawGround,
    /* Отладка/тесты: сколько пятен сейчас на поле и на теле бойца. */
    groundCount: function () { return ground.length; },
    stainCount: function (f) { const a = stains.get(f); return a ? a.length : 0; },
    debugStains: function (f) { return (stains.get(f) || []).map(s => ({ u: s.u, v: s.v, kind: s.kind })); }
  };
})();
