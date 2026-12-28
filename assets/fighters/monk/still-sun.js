'use strict';
// The same clip clock drives the moving disc, the camera and the pose preview.
const StillSun = (() => {
  function sample(frames, tick) {
    let travel = 0;
    for (const frame of frames) {
      if (tick < frame.ticks) {
        const progress = Math.min(1, Math.max(0, tick) / Math.max(1, frame.ticks - 1));
        return {kind: frame.sun, progress, travel: frame.sun === 'flight' ? progress : travel};
      }
      if (frame.sun === 'flight') travel = 1;
      tick -= frame.ticks;
    }
    return {travel};
  }

  function noise(i) { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

  // Позиция диска в момент tk того же клипа — для следа и искр.
  function discAt(kind, t, casterX, casterY, handX, handY, targetX, targetY, height) {
    let x = handX, y = handY;
    if (kind === 'charge') {
      x = casterX + (handX - casterX) * t;
      y = casterY - height * (.54 + .23 * t);
    } else if (kind === 'flight') {
      x += (targetX - handX) * t;
      y += (targetY - handY) * t - Math.sin(Math.PI * t) * height * .11;
    } else if (kind === 'impact') {
      x = targetX; y = targetY;
    }
    return [x, y];
  }

  function hidden(kind) {
    return kind === 'burst' || kind === 'bloom' || kind === 'prayer';
  }

  // Draw only the opaque pixels of the pose. Even very dark costumes reach white.
  function heatedBody(ctx, progress, paint) {
    ctx.save();
    const heat = Math.min(1, progress * 1.3);
    ctx.filter = 'sepia(1) saturate(5) brightness(' + (1.1 + heat) + ')';
    ctx.shadowColor = heat < .55 ? '#ff7d19' : '#ffebad';
    ctx.shadowBlur = 3 + heat * 14;
    paint();
    ctx.shadowBlur = 0;
    ctx.globalAlpha *= heat * heat;
    ctx.filter = 'brightness(0) invert(1)';
    paint();
    ctx.restore();
  }

  function lotus(ctx, x, floor, progress) {
    const open = progress * progress * (3 - 2 * progress);
    ctx.save();
    ctx.translate(x, floor);
    ctx.scale(.30 + .70 * open, .24 + .76 * open);
    ctx.fillStyle = 'rgba(38,25,32,.40)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 4, 0, 0, 2 * Math.PI);
    ctx.fill();
    // Two sepals curl away from the stem as the inner petals unfold.
    ctx.fillStyle = '#567b62';
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.quadraticCurveTo(sign * 17, -17, sign * 36, -7);
      ctx.quadraticCurveTo(sign * 20, -1, 0, -2);
      ctx.fill();
    }
    function petal(angle, length, width, tint) {
      ctx.save();
      ctx.translate(0, -3);
      ctx.rotate(angle * (.18 + .82 * open));
      const color = ctx.createLinearGradient(-width, 0, width * .4, -length);
      color.addColorStop(0, '#ac99ae');
      color.addColorStop(.4, tint);
      color.addColorStop(.85, '#fffdf2');
      color.addColorStop(1, '#ffffff');
      ctx.fillStyle = color;
      ctx.strokeStyle = '#c9b9c9';
      ctx.lineWidth = .85;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-width, -length * .24, -width * .53, -length * .60, 0, -length);
      ctx.bezierCurveTo(width * .36, -length * .68, width, -length * .23, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    for (const angle of [-.57, .57, 0]) petal(angle, 44, 13, '#e8dae7');
    for (const angle of [-1.22, 1.22, -.82, .82]) petal(angle, 36, 12, '#f2e7ed');
    petal(0, 26, 13, '#fff1de');
    for (const angle of [-1.38, 1.38, -.77, .77]) petal(angle, 23, 9, '#f8edf1');
    ctx.restore();
  }

  function burst(ctx, x, y, height, t, oil) {
    ctx.save();
    ctx.translate(x, y);
    const colors = oil ? ['#1b2025', '#68696a', '#b6a48b'] : ['#7b1028', '#bd172b', '#e23b39'];
    ctx.globalAlpha *= 1 - t;
    for (let i = 0; i < 32; i++) {
      const angle = (i + noise(i) * .65) * Math.PI / 16;
      const speed = (.35 + noise(i + 11)) * height;
      const dx = Math.cos(angle) * speed;
      const dy = Math.sin(angle) * speed * .8;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.ellipse(dx * t, dy * t + height * .38 * t * t,
        (2 + 9 * noise(i + 2)) * (1 - .5 * t), 1.6 + noise(i + 41) * 2.4, angle, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw(ctx, phase, casterX, casterY, targetX, targetY, height, dir, floor, oil) {
    if (!phase.kind || phase.kind === 'heat') return;
    if (phase.kind === 'burst') return burst(ctx, targetX, targetY, height, phase.progress, oil);
    if (phase.kind === 'bloom') return lotus(ctx, targetX, floor, phase.progress);
    if (phase.kind === 'prayer') lotus(ctx, targetX, floor, 1);
    const t = phase.progress;
    // At touching distance the charge stays between the two silhouettes.
    const handX = casterX + dir * Math.min(height * .43, Math.abs(targetX - casterX) * .40);
    const handY = casterY - height * .77;
    let x = handX, y = handY, radius = height * .13;
    if (phase.kind === 'charge') {
      x = casterX + (handX - casterX) * t;
      y = casterY - height * (.54 + .23 * t);
      radius *= .3 + .7 * t;
    } else if (phase.kind === 'flight') {
      x += (targetX - handX) * t;
      y += (targetY - handY) * t - Math.sin(Math.PI * t) * height * .11;
    } else if (phase.kind !== 'prayer') {
      x = targetX;
      y = targetY;
    }
    /* Моление после удара: тёплое сияние вокруг монаха и восходящие
       искры — диск уже погас, сцена не должна оставаться пустой. */
    if (phase.kind === 'prayer') {
      const px = casterX, py = casterY - height * .62;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const aura = ctx.createRadialGradient(px, py, 0, px, py, height * .8);
      aura.addColorStop(0, 'rgba(255,214,120,.34)');
      aura.addColorStop(.6, 'rgba(255,150,40,.14)');
      aura.addColorStop(1, 'rgba(255,132,18,0)');
      ctx.fillStyle = aura;
      ctx.fillRect(px - height, py - height, height * 2, height * 2);
      for (let i = 0; i < 9; i++) {
        const rise = (t * .9 + noise(i)) % 1;
        const mx = px + (noise(i + 40) - .5) * height * .7;
        const my = py - rise * height * .55 + height * .1;
        ctx.globalAlpha = (1 - rise) * .7;
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.arc(mx, my, height * .012 * (1 - rise * .5), 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    const impact = phase.kind === 'impact';
    const glow = impact ? height * (.14 + .32 * t) : radius * 2.4;
    ctx.globalAlpha *= impact ? 1 - t : 1;
    if (impact) {
      /* Тёплая вспышка на весь кадр удара. */
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - t) * (1 - t) * .5;
      const flash = ctx.createRadialGradient(0, 0, 0, 0, 0, height * 2.4);
      flash.addColorStop(0, 'rgba(255,240,180,.9)');
      flash.addColorStop(.4, 'rgba(255,170,60,.4)');
      flash.addColorStop(1, 'rgba(255,132,18,0)');
      ctx.fillStyle = flash;
      ctx.fillRect(-height * 2.4, -height * 2.4, height * 4.8, height * 4.8);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1 - t;
    }
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, glow);
    halo.addColorStop(0, '#fff3a8');
    halo.addColorStop(.33, 'rgba(255,176,42,.78)');
    halo.addColorStop(1, 'rgba(255,132,18,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-glow, -glow, glow * 2, glow * 2);
    ctx.strokeStyle = '#fff2a1';
    if (impact) {
      ctx.lineWidth = height * .025;
      ctx.beginPath();
      ctx.arc(0, 0, glow * .8, 0, 2 * Math.PI);
      ctx.stroke();
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * glow * .92, Math.sin(a) * glow * .92);
        ctx.lineTo(Math.cos(a) * glow * 1.24, Math.sin(a) * glow * 1.24);
        ctx.stroke();
      }
      /* Ударная волна и вращающиеся лучи поверх существующих игл. */
      ctx.globalAlpha = (1 - t) * .8;
      ctx.lineWidth = height * .03 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(0, 0, glow * (.8 + 1.8 * t), 0, 2 * Math.PI);
      ctx.stroke();
      ctx.globalAlpha = (1 - t) * .45;
      ctx.lineWidth = height * .012;
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6 + t * 1.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * glow * 1.05, Math.sin(a) * glow * 1.05);
        ctx.lineTo(Math.cos(a) * glow * (1.3 + .9 * t), Math.sin(a) * glow * (1.3 + .9 * t));
        ctx.stroke();
      }
      /* Пыль у земли и разлетающиеся искры. */
      const gy = casterY - y;
      ctx.globalAlpha = (1 - t) * .35;
      ctx.fillStyle = '#d8c9a8';
      ctx.beginPath();
      ctx.ellipse(0, gy, height * (.3 + .9 * t), height * (.06 + .16 * t), 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6 + noise(i) * .6;
        const sp = height * (1.2 + noise(i + 3) * 1.6);
        ctx.globalAlpha = (1 - t) * .9;
        ctx.fillStyle = i % 3 ? '#ffd27a' : '#fff3a8';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * sp * t, Math.sin(a) * sp * t * .7 + height * .9 * t * t,
          height * .02 * (1 - t * .6), 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.scale(dir, 1);
      if (phase.kind === 'charge') {
        /* Вращающиеся чётки вокруг собирающегося диска и искры,
           стекающиеся к нему по спирали. */
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 10; i++) {
          const a = i * Math.PI / 5 + t * 6;
          const rx = height * .30 * (1.15 - .15 * t);
          ctx.globalAlpha = .35 + .45 * t;
          ctx.fillStyle = '#ffe08a';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * rx, Math.sin(a) * rx * .45, height * .016, 0, 2 * Math.PI);
          ctx.fill();
        }
        for (let i = 0; i < 7; i++) {
          const a0 = noise(i + 9) * 6.28;
          const rr = height * .55 * (1 - t) + radius;
          const a = a0 + t * 3;
          ctx.globalAlpha = t * .8;
          ctx.fillStyle = '#ffcf6e';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr * .6, height * .012, 0, 2 * Math.PI);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      if (phase.kind === 'flight') {
        const trail = Math.min(Math.abs(x - handX), height * .65);
        ctx.fillStyle = 'rgba(255,173,41,.65)';
        ctx.beginPath();
        ctx.moveTo(-radius * .3, -radius * .4);
        ctx.lineTo(-trail, 0);
        ctx.lineTo(-radius * .3, radius * .4);
        ctx.fill();
        /* Искры, тянущиеся по недавней траектории диска. */
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 1; k <= 6; k++) {
          const tk = Math.max(0, t - k * .05);
          const p = discAt('flight', tk, casterX, casterY, handX, handY,
            targetX, targetY, height);
          ctx.globalAlpha = .5 * (1 - k / 7);
          ctx.fillStyle = '#ffd27a';
          ctx.beginPath();
          ctx.arc((p[0] - x) * dir, p[1] - y, radius * .45 * (1 - k * .1), 0, 2 * Math.PI);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.rotate(-.16);
      ctx.scale(1, .53);
      ctx.fillStyle = '#ffae28';
      ctx.lineWidth = Math.max(1, radius * .16);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffbd1';
      ctx.beginPath();
      ctx.arc(0, 0, radius * .55, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }
  return {sample, draw, heatedBody, hidden, lotus};
})();
