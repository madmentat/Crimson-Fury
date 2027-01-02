'use strict';
/* =========================================================================
 * Crimson Fury — Renderer: отрисовка бойцов, фонов, эффектов, UI
 * ========================================================================= */

MK.Renderer = (function () {
  let canvas = null, ctx = null;
  let scaleFactor = 1;            // физический пиксель на логический (DPR × качество)
  let quality = 'high';           // 'low' | 'medium' | 'high'

  /* Портреты персонажей (загружаются из assets/fighters/<skin>/portrait.webp) */
  const portraits = {};
  const portraitLoads = {};
  let paintVersion=0;
  const titleArt = typeof Image === 'undefined' ? null : new Image();
  if (titleArt) {
    titleArt.onload=()=>{paintVersion++;};
    titleArt.src = 'assets/brand/title.png';
  }
  function getPortrait(id, variant=0) {
    const url = MK.Sprites?.portraitUrl?.(id,variant);
    if (!url || typeof Image === 'undefined') return null;
    if (portraits[url]) return portraits[url];
    if (portraitLoads[url]) return null;
    const img = portraitLoads[url] = new Image();
    img.onload = () => { portraits[url] = img; paintVersion++; };
    img.src = url;
    return null;
  }

  /* Подсказка «назад» для браузерной версии: Esc в браузере занят
     системой (выход из фуллскрина), поэтому показываем Backspace. */
  function backHint() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return 'Esc';
      if (navigator.standalone === true) return 'Esc';
    } catch (e) { }
    return 'Backspace';
  }

  /* Версия сборки в правом нижнем углу канваса: на удалённом или
     установленном клиенте сразу видно, какая сборка реально загружена. */
  function drawVersionTag() {
    if (!MK.VERSION) return;
    const text = 'v' + MK.VERSION;
    ctx.save();
    ctx.font = '12px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    const w = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(MK.W - w - 20, MK.H - 24, w + 12, 18);
    ctx.fillStyle = '#a8a8c0';
    ctx.fillText(text, MK.W - 14, MK.H - 10);
    ctx.restore();
  }

  function init(c) {
    canvas = c;
    ctx = c.getContext('2d');
    applyTransform();
  }

  /* Пересчитывает физический размер canvas под текущее качество/разрешение.
     Логические координаты игры (MK.W×MK.H) не меняются — только плотность
     пикселей. ctx.setTransform масштабирует всю отрисовку. */
  /* Размер backing-store (физических пикселей canvas). Логический мир
   * всегда MK.W×MK.H (960×540): разрешение меняет только плотность,
   * applyTransform масштабирует всю картинку одним куском с центрированием.
   * Поэтому при 2560×1440 арена, пол, бойцы и HUD остаются пропорциональными
   * и перерисовывать ассеты не нужно. viewW/viewH = 0 — плотность из dpr*quality. */
  let viewW = 0, viewH = 0;
  let curS = 1, curOx = 0, curOy = 0;

  /* -------------------- governor частоты кадров --------------------
     На слабых клиентах (планшет, телефон) узкое место — fillrate: при 2× DPR
     каждый полноэкранный слой съедает GPU. EMA времени кадра ступенчато
     снижает плотность (или возвращает её), чтобы картинка оставалась плавной
     ценой резкости. Сервер в этом расчёте не участвует: чисто клиент-side. */
  const GOV_STEPS = [1, 0.8, 0.62];
  let govLevel = 0, emaDt = 16.7, slowRun = 0, fastRun = 0;
  function noteFrame(dtMs) {
    if (!(dtMs > 0) || dtMs > 500) return;
    emaDt = emaDt * 0.9 + dtMs * 0.1;
    if (emaDt > 23) { slowRun++; fastRun = 0; }
    else if (emaDt < 18) { fastRun++; slowRun = 0; }
    if (slowRun > 28 && govLevel < GOV_STEPS.length - 1) { govLevel++; slowRun = 0; applyTransform(); }
    else if (fastRun > 600 && govLevel > 0) { govLevel--; fastRun = 0; applyTransform(); }
  }
  function lowPerf() { return govLevel > 0 || quality === 'low'; }
  function getTransform() {
    return { s: curS, ox: curOx, oy: curOy, bw: canvas ? canvas.width : 0, bh: canvas ? canvas.height : 0 };
  }

  function applyTransform() {
    if (!canvas || !ctx) return;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    let q = 1;
    if (quality === 'low') q = 0.75;
    else if (quality === 'medium') q = 1;
    scaleFactor = Math.max(0.5, Math.min(3, dpr * q * GOV_STEPS[govLevel]));
    /* При заданном viewW/viewH (режим «Авто (окно)» и фиксированные
     * разрешения) плотность берётся из settings — governor поверх неё. */
    const govMul = GOV_STEPS[govLevel];
    const bw = viewW > 0 ? Math.round(viewW * govMul) : Math.round(MK.W * scaleFactor);
    const bh = viewH > 0 ? Math.round(viewH * govMul) : Math.round(MK.H * scaleFactor);
    canvas.width = bw;
    canvas.height = bh;
    paintVersion++;
    const s = Math.min(bw / MK.W, bh / MK.H);
    const ox = (bw - MK.W * s) / 2;
    const oy = (bh - MK.H * s) / 2;
    curS = s; curOx = ox; curOy = oy;
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(s, 0, 0, s, ox, oy);
    }
    if ('imageSmoothingEnabled' in ctx) ctx.imageSmoothingEnabled = (quality !== 'low');
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'medium';
  }

  /* Публичный resize: задаёт размер backing-store (плотность), а не
   * логический размер мира. w×h — целевое число пикселей (например,
   * 2560×1440 для полноэкранного режима); 0 — вернуть плотность по dpr. */
  function resize(w, h) {
    viewW = (w > 0) ? w : 0;
    viewH = (h > 0) ? h : 0;
    applyTransform();
  }

  /* Публичный setQuality: меняет качество и пересчитывает canvas. */
  function setQuality(q) {
    if (q !== 'low' && q !== 'medium' && q !== 'high') return;
    quality = q;
    applyTransform();
  }

  function getQuality() { return quality; }

  function clear() {
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, MK.W, MK.H);
  }

  /* Очистка всего backing-store при единичной трансформации: поля
   * letterbox'а и края при тряске экрана не сохраняют старый кадр. */
  function clearBuffer(color) {
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = color || '#0a0a1a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  /* -------------------- арена (сцена из scenes/) --------------------
     Если сцена загружена и её слои на месте — рисуем её; иначе падаем
     обратно на старый процедурный фон (headless-тесты, отсутствие PNG). */
  function drawStage(camera = 0, roundElapsed) {
    if (MK.Stages && MK.Stages.draw) {
      if (MK.Stages.draw(ctx, MK.Stages.getTime(), camera, roundElapsed)) return;
    }
    drawStageFallback();
  }

  /* -------------------- фон (простая арена, запасной вариант) -------------------- */
  function drawStageFallback() {
    // небо
    const grad = ctx.createLinearGradient(0, 0, 0, MK.H);
    grad.addColorStop(0, '#1a0a2e');
    grad.addColorStop(0.6, '#2a1a4e');
    grad.addColorStop(1, '#0a0a1a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, MK.W, MK.H);

    // звёзды
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    for (let i = 0; i < 40; i++) {
      const x = (i * 137 + 53) % MK.W;
      const y = (i * 97 + 29) % (MK.H * 0.5);
      ctx.fillRect(x, y, 1, 1);
    }

    // пол
    const floorGrad = ctx.createLinearGradient(0, MK.GROUND, 0, MK.H);
    floorGrad.addColorStop(0, '#2a2a3e');
    floorGrad.addColorStop(1, '#1a1a2e');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, MK.GROUND, MK.W, MK.H - MK.GROUND);

    // линия пола
    ctx.strokeStyle = '#4a4a6e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, MK.GROUND);
    ctx.lineTo(MK.W, MK.GROUND);
    ctx.stroke();

    // колонны на заднем плане
    ctx.fillStyle = '#1a1a3e';
    for (let i = 0; i < 3; i++) {
      const cx = 150 + i * 330;
      ctx.fillRect(cx - 15, 100, 30, MK.GROUND - 100);
      ctx.fillRect(cx - 25, 90, 50, 15);
    }
  }

  /* -------------------- отрисовка бойца -------------------- */
  function drawFighter(f, opponent, tick = 0, position=f, partnerPosition=opponent, subtick=0) {
    if (MK.Effects?.drawSkeleton?.(ctx,f)) return;
    if (f.finishPose === 'lotus' && typeof StillSun !== 'undefined') {
      StillSun.lotus(ctx, f.x, f.y, 1);
      return;
    }
    const c = f.char.colors;
    const isFlashing = f.flashTimer > 0 && f.flashTimer % 4 < 2;
    const isBlood = f.bloodOverlay > 0.3;

    /* --- парная анимация броска: рисует оба бойца сразу ---
     * Вызывается один раз (для бросающего): drawPaired рисует и схваченного.
     * Для схваченного drawFighter просто выходит — его уже нарисовали. */
    if (MK.Sprites && MK.Sprites.drawPaired) {
      if (f.state === 'throw' && opponent?.state === 'thrown' && opponent.grabbedBy === f) {
        ctx.save();
        ctx.translate(position.x, position.y);
        if (f.facing === -1) ctx.scale(-1, 1);
        if (MK.Sprites.drawPaired(ctx, f, opponent, tick, isFlashing, position, partnerPosition, subtick)) {
          ctx.restore();
          return true;
        }
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(position.x, position.y);
    if (f.facing === -1) ctx.scale(-1, 1);
    const bodyW = f.char.bodyW || 56;
    const bodyH = f.char.bodyH || 120;
    const isCrouching = MK.isCrouching(f);
    const drawH = isCrouching ? bodyH * 0.55 : bodyH;
    const isHitstun = f.state === 'hitstun' || f.state === 'blockstun';
    const isDown = f.state === 'knockdown' || f.state === 'getup' || f.state === 'finisher';
    const isThrown = f.state === 'thrown';
    const isDizzy = f.state === 'dizzy';

    /* --- тень (на земле под бойцом, уменьшается с высотой) --- */
    if (!isDown) {
      const airH = Math.max(0, MK.GROUND - position.y);
      const shadowScale = (typeof MK.clamp === 'function') ? MK.clamp(1 - airH / 260, 0.35, 1) : Math.max(0.35, Math.min(1, 1 - airH / 260));
      ctx.save();
      /* Тень прижата к ступням: центр эллипса на линии ног, а не на
         четыре пикселя ниже — иначе казалось, что тень парит над полом. */
      ctx.translate(0, airH);
      ctx.fillStyle = 'rgba(0,0,0,' + (0.3 * shadowScale) + ')';
      ctx.beginPath();
      ctx.ellipse(0, 0, bodyW * 0.5 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (MK.Sprites && MK.Sprites.draw(ctx, f, tick, isFlashing, subtick)) {
      ctx.restore();
      return;
    }

    if (isDown) {
      // лёжа на полу
      ctx.translate(0, -20);
      ctx.rotate(Math.PI / 2 * f.facing);
      drawBody(c, bodyW, bodyH, 0, isBlood, isFlashing, f);
      ctx.restore();
      return;
    }

    if (isThrown) {
      // в воздухе, схвачен
      ctx.translate(0, -40);
      ctx.rotate(0.3 * f.facing);
    }

    if (isDizzy) {
      // качается
      const wobble = Math.sin(Date.now() * 0.01) * 0.15;
      ctx.rotate(wobble);
    }

    /* --- тело --- */
    drawBody(c, bodyW, drawH, isCrouching ? 1 : 0, isBlood, isFlashing, f);

    /* --- кровь / масло (капли) --- */
    if (f.bloodOverlay > 0.1) {
      const isOil = f.char.oil;
      ctx.fillStyle = isOil
        ? 'rgba(26,26,26,' + (f.bloodOverlay * 0.7) + ')'
        : 'rgba(180,20,20,' + (f.bloodOverlay * 0.6) + ')';
      for (let i = 0; i < Math.floor(f.bloodOverlay * 8); i++) {
        const bx = (i * 17 + 7) % bodyW - bodyW / 2;
        const by = -bodyH * 0.2 + (i * 23 + 11) % (bodyH * 0.6);
        ctx.beginPath();
        if (isOil) {
          /* Тёкучее масло: вытянутая капля-потёк, а не круглая кровь. */
          ctx.ellipse(bx, by + f.bloodOverlay * 3,
            1.5 + f.bloodOverlay, 3 + f.bloodOverlay * 4, 0, 0, Math.PI * 2);
        } else {
          ctx.arc(bx, by, 2 + f.bloodOverlay * 2, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      /* У робота — иногда мини-искры на теле при высоком overlay. */
      if (isOil && f.bloodOverlay > 0.5) {
        ctx.strokeStyle = 'rgba(102,204,255,0.5)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const sx = (i * 23 + 11) % bodyW - bodyW / 2;
          const sy = -bodyH * 0.3 + (i * 31 + 7) % (bodyH * 0.5);
          ctx.beginPath();
          ctx.moveTo(sx - 3, sy); ctx.lineTo(sx + 3, sy);
          ctx.moveTo(sx, sy - 3); ctx.lineTo(sx, sy + 3);
          ctx.stroke();
        }
      }
    }

    /* --- эффект при супер-флэше --- */
    if (f.superFlash > 0 && !f.currentAttack?.ability && !f.currentAttack?.dashSpeed) {
      ctx.strokeStyle = 'rgba(255,255,100,' + (f.superFlash / 20) + ')';
      ctx.lineWidth = 3;
      ctx.strokeRect(-bodyW / 2 - 5, -drawH - 5, bodyW + 10, drawH + 10);
    }

    ctx.restore();
  }

  function drawBody(c, w, h, crouch, blood, flash, f) {
    const headR = w * 0.35;
    const headY = -h + headR;
    const torsoTop = headY + headR * 1.2;
    const torsoBot = -h * 0.3;
    const legTop = torsoBot;
    const legBot = 0;

    if (flash) {
      ctx.globalAlpha = 0.5;
    }

    /* ноги */
    ctx.fillStyle = c.pants;
    ctx.fillRect(-w * 0.25, legTop, w * 0.2, legBot - legTop);
    ctx.fillRect(w * 0.05, legTop, w * 0.2, legBot - legTop);

    /* ботинки */
    ctx.fillStyle = c.boots;
    ctx.fillRect(-w * 0.28, legBot - 8, w * 0.26, 8);
    ctx.fillRect(w * 0.02, legBot - 8, w * 0.26, 8);

    /* торс */
    ctx.fillStyle = c.shirt;
    ctx.fillRect(-w * 0.3, torsoTop, w * 0.6, torsoBot - torsoTop);

    /* пояс */
    ctx.fillStyle = c.belt;
    ctx.fillRect(-w * 0.32, torsoBot - 5, w * 0.64, 6);

    /* руки (упрощённо) */
    ctx.fillStyle = c.skin;
    const armY = torsoTop + (torsoBot - torsoTop) * 0.3;
    ctx.fillRect(-w * 0.45, armY, w * 0.15, (torsoBot - torsoTop) * 0.5);
    ctx.fillRect(w * 0.3, armY, w * 0.15, (torsoBot - torsoTop) * 0.5);

    /* голова */
    ctx.fillStyle = c.skin;
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
    ctx.fill();

    /* волосы */
    ctx.fillStyle = c.hair;
    ctx.beginPath();
    ctx.arc(0, headY - headR * 0.2, headR * 1.05, Math.PI, 2 * Math.PI);
    ctx.fill();

    /* глаза */
    ctx.fillStyle = c.eye;
    ctx.fillRect(-headR * 0.4, headY - 2, headR * 0.25, 3);
    ctx.fillRect(headR * 0.15, headY - 2, headR * 0.25, 3);

    /* удар при атаке — простой индикатор */
    if (f.state === 'attack' && f.currentAttack) {
      const a = f.currentAttack;
      if (f.attackFrame >= a.startup && f.attackFrame < a.startup + a.active) {
        ctx.fillStyle = 'rgba(255,255,100,0.4)';
        const hx = a.boxX; // контекст уже отражён при facing === -1
        ctx.fillRect(hx - a.boxW / 2, -h * 0.5 + a.boxY - a.boxH / 2, a.boxW, a.boxH);
      }
    }

    if (flash) {
      ctx.globalAlpha = 1.0;
    }
  }

  /* -------------------- эффекты крови -------------------- */
  function drawBloodParticles(particles) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.fillStyle = 'rgba(' + Math.floor(150 + p.life * 100) + ',20,20,' + (p.life / p.maxLife) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* -------------------- UI: здоровье, супер-шкала -------------------- */
  function drawHUD(f1, f2, timer, round) {
    const barW = 320;
    const barH = 22;
    const barY = 20;
    const gap = 20;

    /* имена; в сетевом бою после имени бойца — никнейм игрока через "/" (красным) */
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd700';
    if (f1.onlineNick) {
      ctx.fillText(f1.char.name, 30, barY - 4);
      const w1 = ctx.measureText(f1.char.name).width;
      ctx.fillStyle = '#ff5555';
      ctx.fillText(' / ' + f1.onlineNick, 30 + w1, barY - 4);
    } else {
      ctx.fillText(f1.char.name, 30, barY - 4);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd700';
    if (f2.onlineNick) {
      const sep2 = ' / ' + f2.onlineNick;
      const sw2 = ctx.measureText(sep2).width;
      ctx.fillText(f2.char.name, MK.W - 30 - sw2, barY - 4);
      ctx.fillStyle = '#ff5555';
      ctx.fillText(sep2, MK.W - 30, barY - 4);
    } else {
      ctx.fillText(f2.char.name, MK.W - 30, barY - 4);
    }

    /* полосы здоровья */
    function drawBar(x, f, align) {
      // фон
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(x, barY, barW, barH);
      ctx.strokeStyle = '#4a4a6e';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, barY, barW, barH);

      // здоровье
      const pct = f.health / f.maxHealth;
      const fillW = barW * pct;
      let col = '#00ff00';
      if (pct < 0.5) col = '#ffff00';
      if (pct < 0.25) col = '#ff4400';
      ctx.fillStyle = col;
      if (align === 'left') {
        ctx.fillRect(x, barY, fillW, barH);
      } else {
        ctx.fillRect(x + barW - fillW, barY, fillW, barH);
      }

      // супер-шкала
      const sY = barY + barH + 4;
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(x, sY, barW, 8);
      ctx.strokeStyle = '#333a55';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, sY + 0.5, barW - 1, 7);
      const mpct = f.meter / f.maxMeter;
      ctx.fillStyle = mpct >= 1 ? '#ff00ff' : '#00aaff';
      if (align === 'left') {
        ctx.fillRect(x, sY, barW * mpct, 8);
      } else {
        ctx.fillRect(x + barW - barW * mpct, sY, barW * mpct, 8);
      }

      // стамина: бег и комбо-брейкер
      const stY = sY + 12;
      const stMax = f.maxStamina || MK.STAMINA_MAX || 100;
      const stPct = MK.clamp((f.stamina != null ? f.stamina : stMax) / stMax, 0, 1);
      const breakerPct = (MK.BREAKER_COST || 50) / stMax;
      const stFill = stPct >= breakerPct ? '#7dff4d' : (stPct > 0.15 ? '#ffb84d' : '#ff5555');
      ctx.fillStyle = '#121a18';
      ctx.fillRect(x, stY, barW, 7);
      ctx.strokeStyle = '#305030';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, stY + 0.5, barW - 1, 6);
      ctx.fillStyle = stFill;
      if (align === 'left') {
        ctx.fillRect(x, stY, barW * stPct, 7);
      } else {
        ctx.fillRect(x + barW - barW * stPct, stY, barW * stPct, 7);
      }
      /* Белая риска — стоимость комбо-брейкера. */
      const markX = align === 'left'
        ? x + barW * breakerPct
        : x + barW - barW * breakerPct;
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(Math.round(markX), stY - 1, 1, 9);

      /* Подписи — внутри шкал, у внешнего края. */
      ctx.font = '7px monospace';
      ctx.textAlign = align === 'left' ? 'left' : 'right';
      const lx = align === 'left' ? x + 4 : x + barW - 4;
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeText('СУПЕР', lx, sY + 7);
      ctx.fillText('СУПЕР', lx, sY + 7);
      ctx.strokeText('СТАМИНА', lx, stY + 6);
      ctx.fillText('СТАМИНА', lx, stY + 6);

      const tags=[];
      if (f.state==='super' && f.char.superCommands) tags.push(f.currentAttack.name);
      if (f.faithTimer) tags.push('Защита '+(f.faithTimer/60).toFixed(1)+' с');
      if (f.overheatTimer) tags.push('Перегрев');
      if (f.shockTimer) tags.push('Разряд · скорость −6%');
      let tagY=stY+20;
      if (f.char.shackles) {
        const segments=f.char.shackles.segments, active=f.shackleTimer>0;
        const panelX=align==='left'?lx:lx-92;
        for (let i=0;i<segments;i++) {
          const xx=panelX+i*19;
          ctx.fillStyle=i<f.shackleSegments?(active?'#ffbf57':'#9de2d6'):'#293139';
          ctx.fillRect(xx,stY+11,16,6);
          ctx.strokeStyle='#10121b';ctx.lineWidth=1;
          ctx.strokeRect(xx-.5,stY+10.5,17,7);
        }
        tags.unshift(active?'Разрыв оков '+(f.shackleTimer/60).toFixed(1)+' с':'Оковы свободы');
        tagY+=11;
      }
      if (tags.length) {
        ctx.font='bold 11px monospace';
        ctx.strokeStyle='#171323';
        ctx.lineWidth=3;
        ctx.fillStyle=f.shockTimer?'#a1ffe3':'#ffe6b5';
        ctx.strokeText(tags.join('  ·  '),lx,tagY);
        ctx.fillText(tags.join('  ·  '),lx,tagY);
      }
    }

    drawBar(gap, f1, 'left');
    drawBar(MK.W - gap - barW, f2, 'right');

    /* таймер */
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = timer <= 10 ? '#ff4444' : '#ffd700';
    ctx.fillText(Math.ceil(timer).toString(), MK.W / 2, barY + 20);

    /* раунд */
    ctx.font = '14px monospace';
    ctx.fillStyle = '#888';
    ctx.fillText('ROUND ' + round, MK.W / 2, barY + 40);
  }

  /* -------------------- текст «БОЙ!» и т.д. -------------------- */
  function drawAnnounce(text, alpha, color) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 64px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || '#ffd700';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.strokeText(text, MK.W / 2, MK.H / 2);
    ctx.fillText(text, MK.W / 2, MK.H / 2);
    ctx.restore();
  }

  /* -------------------- Finish Him / Fatality -------------------- */
  function drawFinishPrompt(data) {
    if (!data) return;
    const w = 620, h = 140;
    const x = MK.W / 2 - w / 2, y = 74;
    const color = data.color || '#ffcc33';
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#000';

    ctx.font = 'bold 42px monospace';
    ctx.lineWidth = 5;
    ctx.fillStyle = color;
    ctx.strokeText(data.title || '', MK.W / 2, y + 36);
    ctx.fillText(data.title || '', MK.W / 2, y + 36);

    if (data.sub) {
      ctx.font = 'bold 17px monospace';
      ctx.lineWidth = 3;
      ctx.fillStyle = '#f0f0f0';
      ctx.strokeText(data.sub, MK.W / 2, y + 72);
      ctx.fillText(data.sub, MK.W / 2, y + 72);
    }
    if (data.hint) {
      ctx.font = 'bold 19px monospace';
      ctx.lineWidth = 3;
      ctx.fillStyle = '#ffe36a';
      ctx.strokeText(data.hint, MK.W / 2, y + 99);
      ctx.fillText(data.hint, MK.W / 2, y + 99);
    }
    if (data.timer) {
      ctx.font = '13px monospace';
      ctx.lineWidth = 2;
      ctx.fillStyle = '#c8c8c8';
      ctx.strokeText('ОСТАЛОСЬ ' + data.timer, MK.W / 2, y + 123);
      ctx.fillText('ОСТАЛОСЬ ' + data.timer, MK.W / 2, y + 123);
    }
    ctx.restore();
  }

  /* -------------------- главное меню -------------------- */
  function drawMainMenu(cursor, simpleFinisher, showExit) {
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, MK.W, MK.H);

    ctx.font = 'bold 56px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff4400';
    if (titleArt && titleArt.complete && titleArt.naturalWidth) {
      /* Логотип с заголовком — единая картинка (aspect 1380:320). Размер
         фиксирован, как у остального UI, но позиция считается от текущего
         MK.W: на широких разрешениях заголовок не уезжает влево. */
      const tw = Math.min(690, MK.W - 40);
      const th = tw * 320 / 1380;
      ctx.drawImage(titleArt, (MK.W - tw) / 2, 6, tw, th);
    } else ctx.fillText('CRIMSON FURY', MK.W / 2, 100);

    const items = [];
    const dyn = (MK.Game && MK.Game.menuItemsText) ? MK.Game.menuItemsText() : null;
    if (dyn && dyn.length) {
      for (let i = 0; i < dyn.length; i++) items.push({ text: dyn[i], y: 190 + i * 42 });
    } else {
      items.push(
        { text: 'ПРОТИВ КОМПЬЮТЕРА', y: 190 },
        { text: '2 ИГРОКА', y: 232 },
        { text: 'ВЫБОР АРЕНЫ', y: 274 },
        { text: 'НАСТРОЙКИ', y: 316 },
        { text: 'НАЗНАЧЕНИЕ КЛАВИШ', y: 358 }
      );
      if (showExit) items.push({ text: 'ВЫХОД', y: 400 });
    }
    /* При семи-восьми пунктах (онлайн/приложение/геймпады) чуть уплотняем
       список, чтобы он не наезжал на нижнюю подсказку. */
    {
      const gap = items.length >= 8 ? 36 : (items.length === 7 ? 38 : 42);
      for (let i = 0; i < items.length; i++) items[i].y = 190 + i * gap;
    }

    for (let i = 0; i < items.length; i++) {
      const selected = (cursor === i);

      if (selected) {
        ctx.fillStyle = '#ffd700';
        ctx.fillRect(MK.W / 2 - 200, items[i].y - 20, 400, 35);
        ctx.fillStyle = '#0a0a1a';
      } else {
        ctx.fillStyle = '#ffffff';
      }

      ctx.font = selected ? 'bold 22px monospace' : '20px monospace';
      ctx.fillText(items[i].text, MK.W / 2, items[i].y);
    }

    ctx.font = '14px monospace';
    ctx.fillStyle = '#666';
    ctx.fillText('D-pad / стик или W/S — выбор  |  ✕ / K — подтвердить', MK.W / 2, MK.H - 40);
    /* Диагностика для удалённых/онлайн-клиентов: сразу видно, сколько
       геймпадов реально видит браузер на этом клиенте. Подробности —
       в пункте меню «ГЕЙМПАДЫ». */
    const pads = MK.Input && MK.Input.padState;
    if (pads && pads.connected) {
      const count = pads.count != null ? pads.count : (pads.p2Connected ? 2 : 1);
      let roles = ' — P1';
      if (count === 2) roles = ' — P1 + P2';
      else if (count > 2) roles = ' — P1 + P2 + ещё ' + (count - 2);
      ctx.font = '12px monospace';
      ctx.fillStyle = '#777';
      ctx.fillText('Геймпады: ' + count + roles, MK.W / 2, MK.H - 70);
    }

    if (simpleFinisher) {
      ctx.font = 'bold 14px monospace';
      ctx.fillStyle = '#ffd700';
      ctx.fillText('★ СЕКРЕТНЫЙ РЕЖИМ: ПРОСТОЕ ДОБИВАНИЕ ★', MK.W / 2, 430);
    }
  }

  /* -------------------- диагностика геймпадов -------------------- */
  function drawGamepadsMenu() {
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, MK.W, MK.H);
    ctx.textAlign = 'center';
    ctx.font = 'bold 36px monospace';
    ctx.fillStyle = '#ff4400';
    ctx.fillText('ГЕЙМПАДЫ', MK.W / 2, 62);

    const list = (MK.Input && MK.Input.padState && MK.Input.padState.list) || [];
    ctx.font = 'bold 18px monospace';
    ctx.fillStyle = '#ffd700';
    ctx.fillText('Подключено: ' + list.length, MK.W / 2, 98);

    if (!list.length) {
      ctx.font = '16px monospace';
      ctx.fillStyle = '#c8c8dc';
      ctx.fillText('Геймпады не найдены.', MK.W / 2, 170);
      ctx.fillText('Подключите геймпад и нажмите на нём любую кнопку.', MK.W / 2, 198);
    } else {
      const maxRows = Math.min(list.length, 6);
      const rowH = list.length > 4 ? 56 : 70;
      const startY = 148;
      for (let i = 0; i < maxRows; i++) {
        const p = list[i];
        const y = startY + i * rowH;
        const active = !!p.active;
        ctx.fillStyle = active ? 'rgba(255,215,0,0.28)' : 'rgba(255,255,255,0.04)';
        ctx.fillRect(80, y - 20, MK.W - 160, rowH - 8);
        ctx.textAlign = 'left';
        ctx.font = 'bold 16px monospace';
        ctx.fillStyle = active ? '#ffd700' : '#ffffff';
        ctx.fillText((p.role || '—') + '  ·  index ' + p.index, 96, y);
        ctx.font = '12px monospace';
        ctx.fillStyle = active ? '#ffe9a0' : '#b8b8cc';
        ctx.fillText('mapping: ' + (p.mapping || 'non-standard'), 300, y);
        ctx.fillStyle = active ? '#ffffff' : '#a8a8c0';
        const idText = String(p.id || '(id не сообщён)');
        const shortId = idText.length > 88 ? idText.slice(0, 87) + '…' : idText;
        ctx.fillText('id: ' + shortId, 96, y + 22);
      }
      if (list.length > maxRows) {
        ctx.textAlign = 'center';
        ctx.font = '12px monospace';
        ctx.fillStyle = '#888';
        ctx.fillText('Показаны первые ' + maxRows + ' из ' + list.length, MK.W / 2, 124);
      }
    }

    ctx.textAlign = 'center';
    ctx.font = '13px monospace';
    ctx.fillStyle = '#999';
    ctx.fillText('Нажмите кнопку на геймпаде — его строка подсветится', MK.W / 2, MK.H - 66);
    ctx.fillText('◯ / ' + backHint() + ' — назад', MK.W / 2, MK.H - 30);
  }

  /* -------------------- секретные настройки -------------------- */
  function drawSecretMenu(simpleFinisher) {
    ctx.save();
    ctx.fillStyle = '#070712';
    ctx.fillRect(0, 0, MK.W, MK.H);

    ctx.font = 'bold 38px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffd700';
    ctx.fillText('СЕКРЕТНЫЕ НАСТРОЙКИ', MK.W / 2, 86);
    ctx.font = '13px monospace';
    ctx.fillStyle = '#8a8aa3';
    ctx.fillText('Доступ по коду из главного меню · настройки сбрасываются при перезапуске', MK.W / 2, 114);

    // единственная настройка
    const rowX = 180, rowY = 178, rowW = MK.W - 360, rowH = 62;
    ctx.fillStyle = '#1b1a36';
    ctx.fillRect(rowX, rowY, rowW, rowH);
    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 2;
    ctx.strokeRect(rowX + 1, rowY + 1, rowW - 2, rowH - 2);

    ctx.textAlign = 'left';
    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('ПРОСТОЕ ДОБИВАНИЕ', rowX + 24, rowY + 39);

    ctx.textAlign = 'right';
    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = simpleFinisher ? '#58ff6a' : '#ff6b6b';
    ctx.fillText(simpleFinisher ? 'ВКЛ' : 'ВЫКЛ', rowX + rowW - 24, rowY + 39);

    ctx.textAlign = 'left';
    ctx.font = '15px monospace';
    ctx.fillStyle = '#c8c8dd';
    ctx.fillText('В фазе Finish Him: L2 + R2 (клавиатура: V + Space) — фаталити без комбинации.', 150, 286);
    ctx.fillText('По умолчанию после ввода кода режим включён. Можно выключить здесь.', 150, 316);
    ctx.font = '13px monospace';
    ctx.fillStyle = '#8a8aa3';
    ctx.fillText('Режим действует только до перезапуска игры.', 150, 348);

    ctx.textAlign = 'center';
    ctx.font = '15px monospace';
    ctx.fillStyle = '#9e9eb8';
    ctx.fillText('← → или ✕ / K — переключить  |  ◯ / ' + backHint() + ' — назад', MK.W / 2, 486);
    ctx.restore();
  }

  /* -------------------- выбор бойцов: плитки в стиле MK3 -------------------- */
  function drawSelectScreen(selectedP1, selectedP2, cursor, phase, vsMode, extra) {
    const chars = MK.CHARACTERS;
    const cols = 3;
    const compact=chars.length>cols*2;
    const cardW=285, cardH=compact?113:170, gapX=20, gapY=compact?10:20;
    const top = 112;
    const left=(MK.W-(cols*cardW+(cols-1)*gapX))/2;
    const dual = !!(extra && extra.dual);
    const p1Cursor = dual && extra.p1Cursor != null ? extra.p1Cursor : -1;
    const p2Cursor = dual && extra.p2Cursor != null ? extra.p2Cursor : -1;
    const p1Locked = !!(extra && extra.p1Locked);
    const p2Locked = !!(extra && extra.p2Locked);
    const indices=extra?.looks?.indices || [-1,-1];
    const variants=extra?.looks?.variants || [0,0];
    const styles=indices.map((index,i)=>MK.Sprites?.appearance?.(chars[index]?.id,variants[i]));

    ctx.save();
    ctx.fillStyle = '#070712';
    ctx.fillRect(0, 0, MK.W, MK.H);

    // едва заметная сетка и тёплый отсвет — фон в духе аркадного селекта
    ctx.strokeStyle = 'rgba(255, 68, 0, 0.10)';
    ctx.lineWidth = 1;
    for (let y = 40; y < MK.H; y += 72) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(MK.W, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 68, 0, 0.06)';
    ctx.fillRect(0, 0, MK.W, 104);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 42px monospace';
    ctx.fillStyle = '#ff4400';
    ctx.fillText('ВЫБОР БОЙЦОВ', MK.W / 2, 48);

    ctx.font = '15px monospace';
    ctx.fillStyle = vsMode === 'ai' ? '#00aaff' : '#ffaa00';
    ctx.fillText(vsMode === 'ai' ? 'РЕЖИМ: ПРОТИВ КОМПЬЮТЕРА' : 'РЕЖИМ: 2 ИГРОКА', MK.W / 2, 74);

    ctx.font = 'bold 16px monospace';
    if (dual) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#58ff6a';
      ctx.fillText('P1: ' + (p1Locked ? 'ВЫБРАН' : 'ВЫБИРАЕТ'), MK.W / 2 - 24, 98);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ff9d38';
      ctx.fillText('P2: ' + (p2Locked ? 'ВЫБРАН' : 'ВЫБИРАЕТ'), MK.W / 2 + 24, 98);
      ctx.textAlign = 'center';
    } else {
      const p1Turn = phase === 'p1';
      ctx.fillStyle = p1Turn ? '#58ff6a' : '#ff9d38';
      ctx.fillText(p1Turn ? 'ИГРОК 1 ВЫБИРАЕТ' : 'ИГРОК 2 ВЫБИРАЕТ', MK.W / 2, 98);
    }

    function badge(text, x, y, bg, fg) {
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, 38, 17);
      ctx.fillStyle = fg;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + 19, y + 9);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }

    for (let i = 0; i < chars.length; i++) {
      const row = Math.floor(i / cols), col = i % cols;
      const x=left+col*(cardW+gapX), y=top+row*(cardH+gapY);
      const ch = chars[i];
      const isP1Cursor = dual ? (p1Cursor === i && !p1Locked) : (phase === 'p1' && cursor === i);
      const isP2Cursor = dual ? (p2Cursor === i && !p2Locked) : (phase === 'p2' && cursor === i);
      const isCursor = isP1Cursor || isP2Cursor;
      const isP1 = (selectedP1 === i);
      const isP2 = (selectedP2 === i);
      const cursorColor = dual
        ? (isP1Cursor && isP2Cursor ? '#ffd700'
          : (isP1Cursor ? '#58ff6a' : (isP2Cursor ? '#ff9d38' : null)))
        : (isCursor ? '#ffd700' : null);

      ctx.fillStyle = isCursor ? '#1d1b38' : '#101024';
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = cursorColor || '#3d3d5f';
      ctx.lineWidth = cursorColor ? 3 : 2;
      ctx.strokeRect(x + 1.5, y + 1.5, cardW - 3, cardH - 3);
      if (cursorColor) {
        ctx.strokeStyle = cursorColor === '#58ff6a' ? 'rgba(88, 255, 106, 0.28)'
          : (cursorColor === '#ff9d38' ? 'rgba(255, 157, 56, 0.28)' : 'rgba(255, 215, 0, 0.28)');
        ctx.lineWidth = 6;
        ctx.strokeRect(x - 3, y - 3, cardW + 6, cardH + 6);
      }

      // портрет-иконка
      const pX=x+12, pY=y+(compact?12:25), pS=compact?89:120;
      ctx.fillStyle = '#05050c';
      ctx.fillRect(pX, pY, pS, pS);
      const side=isP2Cursor ? 1 : isP1Cursor || isP1 ? 0 : isP2 ? 1 : -1;
      const portrait = getPortrait(ch.id,variants[side]);
      if (portrait) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(pX, pY, pS, pS);
        ctx.clip();
        ctx.imageSmoothingEnabled=true;
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(portrait, pX, pY, pS, pS);
        ctx.restore();
      } else {
        // заглушка, пока портрет не загрузился
        ctx.fillStyle = ch.colors.pants || '#222';
        ctx.fillRect(pX + pS * 0.17, pY + pS * 0.44, pS * 0.66, pS * 0.55);
        ctx.fillStyle = ch.colors.shirt || '#444';
        ctx.fillRect(pX + pS * 0.22, pY + pS * 0.31, pS * 0.56, pS * 0.34);
        ctx.fillStyle = ch.colors.skin || '#c99';
        ctx.beginPath();
        ctx.arc(pX + pS * 0.5, pY + pS * 0.25, pS * 0.17, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#2e2e4a';
      ctx.lineWidth = 1;
      ctx.strokeRect(pX + 0.5, pY + 0.5, pS - 1, pS - 1);

      // имя, титул, масса — как на «карточке» бойца
      const tx=pX+pS+10;
      const textW=x+cardW-tx-12;
      ctx.textAlign = 'left';
      ctx.font = 'bold 16px monospace';
      ctx.fillStyle = (isP1 && isP2) ? '#ffffff' : (isP1 ? '#8dff8d' : (isP2 ? '#ffc266' : (isCursor ? '#ffffff' : '#dddddd')));
      ctx.fillText(ch.name, tx, y+(compact?33:44), textW);

      ctx.font = '10px monospace';
      ctx.fillStyle = '#b9b9d0';
      ctx.fillText(ch.title, tx, y+(compact?51:68), textW);

      const massVal = (ch.mass != null) ? ch.mass : MK.MASS_DEFAULT;
      const massLabel = massVal < 0.95 ? 'ЛЁГКАЯ' : (massVal > 1.05 ? 'ТЯЖЁЛЫЙ' : 'СРЕДНЯЯ');
      ctx.font = '10px monospace';
      ctx.fillStyle = massVal < 0.95 ? '#88ccff' : (massVal > 1.05 ? '#ffb06a' : '#b9b9d0');
      ctx.fillText('МАССА ' + massVal.toFixed(2) + ' · ' + massLabel, tx, y+(compact?69:90), textW);

      ctx.font = '10px monospace';
      let cursorLabel = '';
      let cursorLabelColor = '#6f6f8c';
      if (dual) {
        if (isP1Cursor && isP2Cursor) {
          cursorLabel = 'КУРСОР: P1 + P2';
          cursorLabelColor = '#ffd700';
        } else if (isP1Cursor) {
          cursorLabel = 'КУРСОР: P1';
          cursorLabelColor = '#58ff6a';
        } else if (isP2Cursor) {
          cursorLabel = 'КУРСОР: P2';
          cursorLabelColor = '#ff9d38';
        } else if (isP1 || isP2) {
          cursorLabel = 'ВЫБРАН';
        }
      } else if (isCursor) {
        cursorLabel = 'КУРСОР';
        cursorLabelColor = '#ffd700';
      } else if (isP1 || isP2) {
        cursorLabel = 'ВЫБРАН';
      }
      ctx.fillStyle = cursorLabelColor;
      ctx.fillText(cursorLabel, tx, y+(compact?91:116), textW);

      if (isP1) badge('P1', x + cardW - 86, y + 9, '#58ff6a', '#041006');
      if (isP2) badge('P2', x + cardW - 42, y + 9, '#ff9d38', '#1a0b01');
    }

    // выбранные бойцы
    ctx.textAlign = 'left';
    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#58ff6a';
    ctx.fillText(styles[0] ? 'P1 · '+styles[0].name : 'P1: '+(chars[selectedP1]?.name || '—'), 72, 496);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ff9d38';
    ctx.fillText(styles[1] ? 'P2 · '+styles[1].name : 'P2: '+(chars[selectedP2]?.name || '—'), MK.W - 72, 496);

    ctx.textAlign = 'center';
    ctx.font = '13px monospace';
    ctx.fillStyle = '#8a8aa3';
    if (styles.some(Boolean)) {
      ctx.fillStyle='#8cd3f9';
      const key=MK.Input.getKeyBinding('armHi')?.replace(/^(Key|Digit)/,'').replace(/^Numpad/,'Num ');
      const controls=['□',key,'Num 3'].filter(Boolean).join(' / ');
      ctx.fillText(controls+' · сменить облик Тлауиколя', MK.W/2, 496, 450);
      ctx.fillStyle='#8a8aa3';
    }
    ctx.fillText(dual
      ? 'P1 и P2: каждый своим D-pad/стиком — курсор  |  ✕ — подтвердить  |  ◯ — отмена'
      : 'Стрелки / D-pad / стик — выбор  |  ✕ / K — подтвердить  |  ◯ / ' + backHint() + ' — назад',
      MK.W / 2, 522);
    ctx.restore();
  }
  /* -------------------- меню выбора арены -------------------- */
  function drawVersus(fighters, stage, progress, error, online, variants=[]) {
    const bg = ctx.createLinearGradient(0,0,MK.W,MK.H);
    bg.addColorStop(0,'#1c1219');
    bg.addColorStop(.54,'#412029');
    bg.addColorStop(1,'#111819');
    ctx.fillStyle=bg;
    ctx.fillRect(0,0,MK.W,MK.H);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillStyle='#e7c68c';
    ctx.font='bold 17px monospace';
    ctx.fillText((stage?.name || 'CRIMSON FURY').toUpperCase(),480,39);
    for (const [i,ch] of fighters.entries()) {
      const x=i ? 551 : 105, y=69,w=304,h=309;
      ctx.fillStyle=i ? '#263331' : '#382028';
      ctx.fillRect(x,y,w,h);
      const pic=getPortrait(ch.id,variants[i]);
      if (pic) {
        const skin=MK.localSprites.bindings[ch.id];
        const facing=MK.localSprites.characters[skin].portraitFacing;
        const flip=(i===0) !== (facing==='right');
        const side=Math.min(pic.width,pic.height);
        ctx.save();
        ctx.translate(x+(flip?w:0),y);
        if(flip)ctx.scale(-1,1);
        ctx.imageSmoothingEnabled=true;
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(pic,(pic.width-side)/2,(pic.height-side)/2,side,side,0,0,w,h);
        ctx.restore();
      }
      ctx.strokeStyle=i ? '#a8a27e' : '#d29d6e';
      ctx.lineWidth=2;
      ctx.strokeRect(x,y,w,h);
      ctx.fillStyle='#fff0d3';
      ctx.font='bold 20px monospace';
      ctx.fillText(ch.name,x+w/2,400,w+18);
      const style=MK.Sprites?.appearance?.(ch.id,variants[i]);
      if (style) {
        ctx.fillStyle='#e7c68c';
        ctx.font='13px monospace';
        ctx.fillText(style.name,x+w/2,421,w);
      }
    }
    ctx.font='italic bold 75px Georgia, serif';
    ctx.lineWidth=5;
    ctx.strokeStyle='#271421';
    ctx.strokeText('VS',477,225);
    ctx.fillStyle='#ffd185';
    ctx.fillText('VS',477,225);
    ctx.fillStyle='#65404b';
    ctx.fillRect(256,439,448,5);
    ctx.fillStyle=error ? '#d88672' : '#edbb76';
    ctx.fillRect(256,439,448*progress,5);
    ctx.font='15px monospace';
    ctx.fillStyle='#ffe2b7';
    ctx.fillText(error ? 'Не удалось загрузить бой' : progress<1
      ? 'Загрузка бойцов и арены · '+Math.floor(progress*100)+'%' : 'Арена готова',480,474);
    if(error || !online) {
      ctx.font='13px monospace';
      ctx.fillText(error && !online ? 'K / ✕ — повторить   ·   '+backHint()+' / ◯ — назад'
        : backHint()+' / ◯ — назад',480,508);
    }
  }

  function drawStageMenu(scenes, cursor, activeIndex) {
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, MK.W, MK.H);

    ctx.font = 'bold 40px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff4400';
    ctx.fillText('ВЫБОР АРЕНЫ', MK.W / 2, 70);

    if (!scenes || !scenes.length) {
      ctx.font = '18px monospace';
      ctx.fillStyle = '#888';
      ctx.fillText('Каталог арен пуст (scenes/catalog.js)', MK.W / 2, MK.H / 2);
      ctx.font = '14px monospace';
      ctx.fillStyle = '#666';
      ctx.fillText(backHint() + ' — назад', MK.W / 2, MK.H - 30);
      return;
    }

    const startY = 130;
    const rowH = Math.min(46, Math.floor((MK.H - startY - 62) / Math.max(1, scenes.length - 1)));
    for (let i = 0; i < scenes.length; i++) {
      const y = startY + i * rowH;
      const selected = (cursor === i);
      const isActive = (activeIndex === i);

      if (selected) {
        ctx.fillStyle = '#ffd700';
        ctx.fillRect(120, y - 22, MK.W - 240, rowH - 6);
      }

      ctx.font = selected ? 'bold 20px monospace' : '18px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = selected ? '#0a0a1a' : '#ffffff';
      ctx.fillText(scenes[i].name || scenes[i].scene_id, 145, y);

      if (isActive) {
        ctx.textAlign = 'right';
        ctx.font = 'bold 14px monospace';
        ctx.fillStyle = selected ? '#0a0a1a' : '#00ff00';
        ctx.fillText('ТЕКУЩАЯ', MK.W - 145, y);
      }
    }

    ctx.font = '14px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#888';
    ctx.fillText('D-pad / стик или ↑/↓ — выбор  |  ✕ / K — подтвердить  |  ◯ / ' + backHint() + ' — назад', MK.W / 2, MK.H - 30);
  }

  /* -------------------- меню назначения клавиш -------------------- */
  function drawKeybindMenu(actions, names, cursor, bindingMode, bindingAction) {
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, MK.W, MK.H);

    ctx.font = 'bold 36px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff4400';
    ctx.fillText('НАЗНАЧЕНИЕ КЛАВИШ', MK.W / 2, 60);

    ctx.font = '14px monospace';
    ctx.fillStyle = '#888';
    ctx.fillText('D-pad / ↑↓ — выбор  |  ✕ — назначить клавишу  |  R1 / P — сброс  |  ◯ / ' + backHint() + ' — назад', MK.W / 2, 90);

    const startY = 122;
    const rowHeight = 23;
    const bindings = MK.Input.getCurrentBindings();

    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      const y = startY + i * rowHeight;
      const selected = (cursor === i);
      const binding = bindingMode && bindingAction === action;

      // выделение
      if (selected) {
        ctx.fillStyle = binding ? '#ff6600' : '#ffd700';
        ctx.fillRect(100, y - 18, MK.W - 200, rowHeight);
      }

      // имя действия
      ctx.font = selected ? 'bold 16px monospace' : '14px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = selected ? '#0a0a1a' : '#ffffff';
      ctx.fillText(names[action] || action, 120, y);

      // текущая клавиша
      let keyName = '—';
      for (const code in bindings) {
        if (bindings[code] === action) {
          keyName = code.replace('Key', '').replace('Digit', '');
          break;
        }
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = selected ? '#0a0a1a' : '#00aaff';
      ctx.fillText(keyName, MK.W - 120, y);

      if (binding) {
        ctx.fillStyle = '#ff0000';
        ctx.textAlign = 'center';
        ctx.fillText('НАЖМИТЕ КЛАВИШУ...', MK.W / 2, y);
      }
    }

    // подсказка внизу
    ctx.font = '12px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#666';
    ctx.fillText('◯ / ' + backHint() + ' — назад в меню', MK.W / 2, MK.H - 30);
  }

  /* -------------------- меню настроек -------------------- */
  function drawSettings(cursor) {
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, MK.W, MK.H);

    ctx.font = 'bold 40px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff4400';
    ctx.fillText('НАСТРОЙКИ', MK.W / 2, 64);

    const S = (typeof MK.Settings !== 'undefined') ? MK.Settings : null;
    const items = [];
    if (S) {
      const acc = (MK.Online && MK.Online.getUser) ? MK.Online.getUser() : null;
      items.push({ label: 'АККАУНТ', value: acc ? acc.nickname : 'РЕГИСТРАЦИЯ ПО ПОЧТЕ' });
      const q = S.get('quality');
      const qLabel = (S.QUALITY_OPTIONS.find(o => o.id === q) || {}).label || q;
      const r = S.get('resolution');
      const rLabel = (S.RES_OPTIONS.find(o => o.id === r) || {}).label || r;
      items.push({ label: 'КАЧЕСТВО ГРАФИКИ', value: qLabel });
      items.push({ label: 'РАЗРЕШЕНИЕ', value: rLabel });
      items.push({ label: 'ПОЛНОЭКРАННЫЙ РЕЖИМ', value: S.get('fullscreen') ? 'ВКЛ' : 'ВЫКЛ' });
      items.push({ label: 'МУЗЫКА', value: S.get('music') ? 'ВКЛ' : 'ВЫКЛ' });
      items.push({ label: 'ДИКТОР', value: S.get('calls') ? 'ВКЛ' : 'ВЫКЛ' });
      items.push({ label: 'ГОЛОСА БОЙЦОВ', value: S.get('voices') ? 'ВКЛ' : 'ВЫКЛ' });
      items.push({ label: 'КРОВАВЫЕ ПЯТНА', value: S.get('blood') ? 'ВКЛ' : 'ВЫКЛ' });
      items.push({ label: 'УПРАВЛЕНИЕ', value: 'КЛАВИШИ' });
      items.push({ label: 'СБРОС НАСТРОЕК', value: '' });
    } else {
      items.push({ label: 'НАСТРОЙКИ НЕДОСТУПНЫ', value: '' });
    }

    const startY = 116;
    const rowH = 42;
    for (let i = 0; i < items.length; i++) {
      const y = startY + i * rowH;
      const selected = (cursor === i);
      if (selected) {
        ctx.fillStyle = '#ffd700';
        ctx.fillRect(90, y - 20, MK.W - 180, rowH - 4);
      }
      ctx.font = selected ? 'bold 18px monospace' : '16px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = selected ? '#0a0a1a' : '#ffffff';
      ctx.fillText(items[i].label, 110, y);
      if (items[i].value) {
        ctx.textAlign = 'right';
        ctx.fillStyle = selected ? '#0a0a1a' : '#00aaff';
        ctx.fillText(items[i].value, MK.W - 110, y);
      }
    }

    ctx.font = '13px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#888';
    ctx.fillText('↑↓ / стик — выбор  |  ✕ / K — изменить  |  ◯ / ' + backHint() + ' — назад', MK.W / 2, MK.H - 26);
  }

  /* -------------------- старое меню (для совместимости) -------------------- */
  function drawMenu(selectedP1, selectedP2, cursor) {
    drawSelectScreen(selectedP1, selectedP2, cursor, 'p1', 'ai');
  }

  return {
    init: init,
    clear: clear,
    clearBuffer: clearBuffer,
    drawStage: drawStage,
    drawStageFallback: drawStageFallback,
    drawFighter: drawFighter,
    drawBloodParticles: drawBloodParticles,
    drawHUD: drawHUD,
    drawAnnounce: drawAnnounce,
    drawFinishPrompt: drawFinishPrompt,
    drawMainMenu: drawMainMenu,
    drawGamepadsMenu: drawGamepadsMenu,
    drawVersionTag: drawVersionTag,
    drawSecretMenu: drawSecretMenu,
    drawSelectScreen: drawSelectScreen,
    drawVersus: drawVersus,
    drawKeybindMenu: drawKeybindMenu,
    drawStageMenu: drawStageMenu,
    drawSettings: drawSettings,
    drawMenu: drawMenu,
    resize: resize,
    setQuality: setQuality,
    getQuality: getQuality,
    noteFrame: noteFrame,
    lowPerf: lowPerf,
    getTransform: getTransform,
    paintVersion: ()=>paintVersion,
    getCtx: function () { return ctx; }
  };
})();
