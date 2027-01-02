'use strict';
/* =========================================================================
 * Crimson Fury — Effects: частицы, кровь, расчлененка, тряска экрана
 * ========================================================================= */

MK.Effects = (function () {
  let particles = [];
  let screenShake = { x: 0, y: 0, intensity: 0 };
  let hitSparks = [];
  let maxParticles = 200;
  let heads = [];
  let lightning = [];
  const skeletons = new Map();
  const clothingAsh = [];
  const remainsLoads = new Map();

  const skeletonPoses = {
    stand: 'bones_stand', kneel: 'bones_kneel', lie: 'bones_lie', sit: 'bones_sit',
    headlessStand: 'bones_cut_stand', headlessKneel: 'bones_cut_kneel',
    headlessLie: 'bones_cut_lie'
  };
  const collapse = [
    [8,'bones_cut_stand'],[15,'bones_cut_kneel'],[21,'bones_cut_tip'],
    [27,'bones_cut_lean'],[34,'bones_cut_fall'],[Infinity,'bones_cut_lie']
  ];
  const ashPoses = {spread:'ash_spread',heap:'ash_heap',scorch:'ash_scorch'};

  function prepareRemains(kind) {
    const atlases=globalThis.CrimsonAssets?.remains?.atlases;
    if (!atlases || typeof Image==='undefined') return Promise.resolve(false);
    if (kind===undefined) {
      return Promise.all(Object.keys(atlases).map(prepareRemains)).then(results=>results.every(Boolean));
    }
    if (!atlases[kind]) return Promise.resolve(false);
    if (remainsLoads.has(kind)) return remainsLoads.get(kind).ready;
    const image=new Image();
    const ready=new Promise(resolve=>{
      image.onload=()=>resolve(true);
      image.onerror=()=>{
        remainsLoads.delete(kind);
        resolve(false);
      };
    });
    remainsLoads.set(kind,{image,ready});
    image.src=atlases[kind].url;
    return ready;
  }

  function drawRemainsFrame(ctx,kind,frame,x,y,height,facing=1,rotation=0,widthScale=1) {
    const data=globalThis.CrimsonAssets?.remains;
    const atlas=data?.atlases[kind], image=remainsLoads.get(kind)?.image;
    if (!atlas || !image?.complete || !image.naturalWidth) return false;
    const index=atlas.frames.indexOf(frame);
    if (index<0) return false;
    const [w,h]=data.size, [ax,ay]=data.anchors?.[frame]||data.anchor;
    const scale=height/data.referenceHeight;
    ctx.save();
    ctx.translate(x,y);
    if (rotation) ctx.rotate(rotation);
    ctx.scale(facing===-1?-1:1,1);
    ctx.drawImage(image,(index%atlas.columns)*w,Math.floor(index/atlas.columns)*h,w,h,
      -ax*scale*widthScale,-ay*scale,w*scale*widthScale,h*scale);
    ctx.restore();
    return true;
  }

  function showSkeleton(f,pose=f?.finishPose) {
    if (!f?.isDead) return false;
    if (pose===undefined || pose===null) pose='lie';
    const frame=Object.hasOwn(skeletonPoses,pose)?skeletonPoses[pose]:null;
    if (!frame && pose!=='beheaded') return false;
    skeletons.set(f,{frame,age:0});
    prepareRemains('bones');
    return true;
  }

  function drawSkeleton(ctx,f) {
    if (!f?.isDead) return false;
    const state=skeletons.get(f);
    if (!state) return false;
    const frame=state.frame||collapse.find(([until])=>state.age<until)[1];
    const height=f.char.bodyH||120;
    const widthScale=MK.clamp((f.char.bodyW||56)/height/.44,.86,1.14);
    return drawRemainsFrame(ctx,'bones',frame,f.x,f.y,height,f.facing,0,widthScale);
  }

  /* Масштаб скелета подгоняется под рост персонажа: длина скелета
     пропорциональна его bodyH (видимый рост), ширина — телосложению.
     Экспортируется для тестов. */
  function skeletonScale(f) {
    return (f?.char?.bodyH||120)/256;
  }

  function hasSkeleton(f) {
    const image=remainsLoads.get('bones')?.image;
    return !!(f?.isDead && skeletons.has(f) && image?.complete && image.naturalWidth);
  }

  /* Поза скелета независимо от загрузки атласа (для тестов/отладки). */
  function skeletonFrame(f) {
    const state=skeletons.get(f);
    return f?.isDead && state ? state.frame : null;
  }

  function addClothingAsh(x,y=MK.GROUND,{shape='spread',scale=1,billow=true}={}) {
    if (!Object.hasOwn(ashPoses,shape)) return false;
    if (clothingAsh.length>=16) clothingAsh.shift();
    clothingAsh.push({x,y,frame:ashPoses[shape],scale,age:billow?0:80});
    prepareRemains('ash');
    return true;
  }

  function drawAshGround(ctx) {
    for (const ash of clothingAsh) {
      drawRemainsFrame(ctx,'ash',ash.frame,ash.x,ash.y,128*ash.scale);
    }
  }

  function drawAshAir(ctx) {
    for (const ash of clothingAsh) {
      const {x,y,age,scale}=ash;
      if (age>=80) continue;
      const t=age/80;
      ctx.save();
      ctx.globalAlpha=Math.min(1,age/5)*(1-t)*.84;
      drawRemainsFrame(ctx,'ash','ash_plume',x+23*t,y-52*t,scale*(118+52*t));
      drawRemainsFrame(ctx,'ash','ash_puff',x-24*t,y-12-52*t,scale*(103+63*t));
      if (age<47) drawRemainsFrame(ctx,'ash','ash_flakes',x+24*t,y-29-39*t,117*scale,1,.62*t);
      ctx.restore();
    }
  }

  const boltStyles = {
    arc: {life:11,width:2,tint:'#27dfa8',core:'#defff5',segments:7,bend:12},
    machine: {life:13,width:2.6,tint:'#469cff',core:'#e6f9ff',segments:7,bend:9},
    faith: {life:18,width:3,tint:'#ff963e',core:'#ffeabd',segments:12,bend:20},
    judgement: {life:25,width:7,tint:'#e9a052',core:'#fff6de',segments:14,bend:40}
  };
  function addLightning(x1,y1,x2,y2,kind) {
    const style=boltStyles[kind];
    const length=Math.hypot(x2-x1,y2-y1)||1;
    const nx=(y2-y1)/length, ny=(x1-x2)/length;
    const points=[[x1,y1]];
    for (let i=1;i<style.segments;i++) {
      const t=i/style.segments, offset=MK.rand(-style.bend,style.bend);
      points.push([x1+(x2-x1)*t+nx*offset,y1+(y2-y1)*t+ny*offset]);
    }
    points.push([x2,y2]);
    lightning.push({points,kind,style,life:style.life,side:MK.rand(0,1)<.5?-1:1});
  }
  function drawLightning(ctx) {
    for (const bolt of lightning) {
      const {style,points,life}=bolt;
      const fade=life/style.life;
      ctx.save();
      ctx.lineJoin='round';
      ctx.lineCap='round';
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
      ctx.strokeStyle=style.tint;
      ctx.lineWidth=style.width*3.1;
      ctx.globalAlpha=fade*.40;
      ctx.stroke();
      ctx.strokeStyle=style.core;
      ctx.lineWidth=style.width*(.5+fade*.5);
      ctx.globalAlpha=fade;
      ctx.stroke();
      if (bolt.kind==='faith' || bolt.kind==='judgement') {
        ctx.beginPath();
        const [x,y]=points[Math.floor(points.length*.47)];
        const side=bolt.side*style.bend;
        ctx.moveTo(x,y);
        ctx.lineTo(x+side,y+19);
        ctx.lineTo(x+side*1.1,y+51);
        ctx.lineTo(x+side*2.7,y+76);
        ctx.lineWidth=style.width*.38;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* -------------------- частицы -------------------- */
  function addParticle(x, y, vx, vy, size, life, color, type) {
    if (particles.length >= maxParticles) particles.shift();
    particles.push({
      x: x, y: y, vx: vx, vy: vy,
      size: size, life: life, maxLife: life,
      color: color || '#cc0000',
      type: type || 'blood',
      gravity: 0.15
    });
  }

  function addFeatherBurst(x,y,direction) {
    for (let i=0;i<16;i++) {
      const side=i%2===0?direction:-direction;
      addParticle(x+MK.rand(-13,13),y+MK.rand(-10,9),
        side*MK.rand(1.6,6.2)+direction*.5,MK.rand(-7,1.3),
        MK.rand(5,11),MK.rand(53,91),i%3===0?'#687c99':'#293547','feather');
      particles[particles.length-1].gravity=.085;
    }
  }

  function addBloodSpray(x, y, dir, count, intensity) {
    for (let i = 0; i < count; i++) {
      const angle = dir * (0.5 + Math.random() * 1.5);
      const speed = 2 + Math.random() * 5 * intensity;
      const vx = Math.cos(angle) * speed + (Math.random() - 0.5) * 2;
      const vy = -Math.abs(Math.sin(angle) * speed) - Math.random() * 3;
      const size = 2 + Math.random() * 4 * intensity;
      const life = 30 + Math.random() * 40;
      addParticle(x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 20,
        vx, vy, size, life, '#cc0000', 'blood');
    }
  }

  /* Чёрное масло робота: густые капли + иногда вылетают шестерёнки.
     forceType — принудительный тип частицы (гарантия разнообразия в
     коротких вспышках, см. addOilSpray). */
  function addOilParticle(x, y, vx, vy, size, life, forceType) {
    const roll = Math.random();
    const type = forceType || (roll < 0.22 ? 'gear' : (roll < 0.42 ? 'spring' : 'oil'));
    addParticle(x, y, vx, vy, size, life,
      type === 'gear' ? '#888888' : (type === 'spring' ? '#c8ccd2' : '#1a1a1a'), type);
  }

  /* Чёрное масло робота: густые капли, шестерёнки и пружины.
     Первые три частицы — по одной каждого типа: даже короткая вспышка
     (6 частиц после масштаба урона) читается как масло+шестерёнки+пружины. */
  function addOilSpray(x, y, dir, count, intensity) {
    const forced = ['oil', 'gear', 'spring'];
    for (let i = 0; i < count; i++) {
      const angle = dir * (0.5 + Math.random() * 1.5);
      const speed = 2 + Math.random() * 5 * intensity;
      const vx = Math.cos(angle) * speed + (Math.random() - 0.5) * 2;
      const vy = -Math.abs(Math.sin(angle) * speed) - Math.random() * 3;
      const size = 3 + Math.random() * 5 * intensity;
      const life = 35 + Math.random() * 45;
      addOilParticle(x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 20,
        vx, vy, size, life, i < 3 ? forced[i] : null);
    }
  }

  function addGore(x, y, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 8;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed - 3;
      const size = 4 + Math.random() * 8;
      const life = 50 + Math.random() * 60;
      const type = Math.random() < 0.3 ? 'bone' : 'blood';
      addParticle(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30,
        vx, vy, size, life, type === 'bone' ? '#e8d8b8' : '#aa0000', type);
    }
  }

  /* Масляный фонтан: масло, шестерёнки и пружины бьют вверх и в сторону. */
  function addOilFountain(x, y, dir, count, intensity) {
    const side = dir >= 0 ? 1 : -1;
    const power = intensity || 1;
    for (let i = 0; i < count; i++) {
      const vx = side * (0.5 + Math.random() * 4.5) * power + (Math.random() - 0.5) * 2;
      const vy = -(2.5 + Math.random() * 6) * power;
      const size = 3 + Math.random() * 5 * power;
      const life = 31 + Math.random() * 42;
      addOilParticle(x + (Math.random() - 0.5) * 12, y + (Math.random() - 0.5) * 8,
        vx, vy, size, life);
    }
  }

  function addRobotGore(x, y, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 8;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed - 3;
      const size = 4 + Math.random() * 7;
      const life = 48 + Math.random() * 55;
      addOilParticle(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30,
        vx, vy, size, life);
    }
  }

  /* Кровавый фонтан: кровь бьёт вверх и в сторону от удара. */
  function addBloodFountain(x, y, dir, count, intensity) {
    const side = dir >= 0 ? 1 : -1;
    const power = intensity || 1;
    for (let i = 0; i < count; i++) {
      const vx = side * (0.5 + Math.random() * 4.5) * power + (Math.random() - 0.5) * 2;
      const vy = -(2.5 + Math.random() * 6) * power;
      const size = 2 + Math.random() * 4 * power;
      const life = 28 + Math.random() * 40;
      addParticle(x + (Math.random() - 0.5) * 12, y + (Math.random() - 0.5) * 8,
        vx, vy, size, life, '#cc0000', 'blood');
    }
  }

  /* Тарантино-дождь: кровь, обвалившаяся после артериального фонтана.
     Капли рождаются высоко и падают дождём (gravity тянет вниз). */
  function addBloodRain(x, y, count, spread) {
    const sp = spread || 8;
    for (let i = 0; i < count; i++) {
      const vx = (Math.random() - 0.5) * sp;
      const vy = -Math.random() * 1.5;
      const size = 1.5 + Math.random() * 3;
      const life = 45 + Math.random() * 45;
      addParticle(x + (Math.random() - 0.5) * sp * 2.4, y,
        vx, vy, size, life, '#aa0000', 'blood');
    }
  }

  /* Отрубленная голова летит по дуге, затем лежит на полу. */
  function addSeveredHead(x, y, vx, vy, charId, bodyH, facing, skull=false, variant=0) {
    heads.push({
      x: x, y: y, vx: vx, vy: vy,
      charId: charId, bodyH: bodyH, facing: facing === -1 ? -1 : 1, skull, variant,
      rotation: 0, rotSpeed: (vx >= 0 ? 1 : -1) * (0.12 + Math.random() * 0.13),
      grounded: false
    });
  }

  function addSeveredSkull(x,y,vx,vy,bodyH=120,facing=1) {
    prepareRemains('bones');
    addSeveredHead(x,y,vx,vy,null,bodyH,facing,true);
  }

  /* Искры/мини-молнии при получении урона роботом — вместо крови.
   * Часть частиц — зигзаг-молния по направлению полёта. */
  function addRobotSparks(x, y, count) {
    for (let i = 0; i < (count || 5); i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 6;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed - 2;
      const life = 12 + Math.random() * 18;
      const bolt = i % 2 === 0;
      addParticle(x, y, vx, vy, 2 + Math.random() * 3, life,
        bolt ? '#a0e6ff' : '#66ccff', bolt ? 'bolt' : 'spark');
    }
  }

  /* Голова, лопнувшая как арбуз от фугаса 20 мм: только ошметки и
   * брызги — целой головы нет вовсе. Для робота добавляются шестерёнки
   * и масло, для плоти — фонтан крови. */
  function addHeadBurst(x, y, dir, charId, bodyH) {
    const robot = charId === 'robot';
    const colors = robot
      ? ['#8d939c', '#565c66', '#c8ccd2', '#3a3f46']
      : ['#a33a3a', '#c05050', '#7e2626', '#d4a574'];
    for (let i = 0; i < 26; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 8;
      addParticle(x, y,
        Math.cos(ang) * spd + dir * 3, Math.sin(ang) * spd - 3,
        2 + Math.random() * 4, 35 + Math.random() * 35,
        colors[i % colors.length], 'shard');
    }
    if (robot) {
      for (let i = 0; i < 4; i++) {
        addParticle(x, y, (Math.random() - 0.5) * 9, -4 - Math.random() * 6,
          2 + Math.random() * 2, 45 + Math.random() * 25, '#888888', 'gear');
      }
      addOilSpray(x, y, dir, 14, 1.6);
    } else {
      addBloodFountain(x, y, dir, 24, 1.6);
    }
  }

  function addHitSpark(x, y) {
    hitSparks.push({
      x: x, y: y,
      life: 8, maxLife: 8,
      size: 15 + Math.random() * 10
    });
  }

  /* -------------------- тряска экрана -------------------- */
  function shake(intensity) {
    screenShake.intensity = Math.max(screenShake.intensity, intensity);
  }

  function updateShake() {
    if (screenShake.intensity > 0) {
      screenShake.x = (Math.random() - 0.5) * screenShake.intensity * 2;
      screenShake.y = (Math.random() - 0.5) * screenShake.intensity * 2;
      screenShake.intensity *= 0.85;
      if (screenShake.intensity < 0.5) {
        screenShake.intensity = 0;
        screenShake.x = 0;
        screenShake.y = 0;
      }
    }
  }

  /* -------------------- обновление частиц -------------------- */
  function updateParticles() {
    for (const state of skeletons.values()) if (!state.frame && state.age<34) state.age++;
    for (const ash of clothingAsh) if (ash.age<80) ash.age++;
    lightning=lightning.filter(bolt=>--bolt.life>0);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      /* Вихрь выкат-пинка почти не падает: закрученное кольцо
         должно висеть позади бойца и таять, а не сыпаться в пол. */
      p.vy += p.type === 'vortex' ? p.gravity * 0.2 : p.gravity;
      p.vx *= 0.99;
      p.life--;
      if (p.type==='feather' && p.y>=MK.GROUND) {
        p.y=MK.GROUND;
        p.vx*=.45;
        p.vy=0;
        p.gravity=0;
      }

      // удаление частиц ниже пола или с кончившимся временем
      if (p.life <= 0 || p.y > MK.H + 20) {
        particles.splice(i, 1);
      }
    }

    // искры
    for (let i = hitSparks.length - 1; i >= 0; i--) {
      hitSparks[i].life--;
      if (hitSparks[i].life <= 0) hitSparks.splice(i, 1);
    }

    // головы: баллистика до пола
    for (let i = 0; i < heads.length; i++) {
      const h = heads[i];
      if (h.grounded) continue;
      h.x += h.vx;
      h.y += h.vy;
      h.vy += 0.42;
      h.vx *= 0.992;
      h.rotation += h.rotSpeed;
      if (h.y >= MK.GROUND) {
        h.y = MK.GROUND;
        h.grounded = true;
        h.vx = 0;
        h.vy = 0;
        h.rotation = 0;
      }
      h.x = MK.clamp(h.x, MK.STAGE_LEFT, MK.STAGE_RIGHT);
    }
  }

  /* -------------------- отрисовка -------------------- */
  function drawParticles(ctx) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = p.life / p.maxLife;

      if (p.type === 'bone') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 0.1);
        ctx.fillStyle = 'rgba(232,216,184,' + alpha + ')';
        ctx.fillRect(-p.size / 2, -2, p.size, 4);
        ctx.restore();
      } else if (p.type === 'feather') {
        const age=p.maxLife-p.life, length=p.size, landed=p.y>=MK.GROUND;
        ctx.save();
        ctx.translate(p.x,p.y);
        ctx.rotate(landed?-.14:age*.25*Math.sign(p.vx)+Math.sin(age*.24)*.45);
        ctx.globalAlpha=Math.min(1,alpha*2);
        ctx.fillStyle=p.color;
        ctx.strokeStyle='#8ba3c1';
        ctx.lineWidth=.85;
        ctx.beginPath();
        ctx.moveTo(-length*.5,0);
        ctx.quadraticCurveTo(-length*.11,-length*.42,length*.63,-length*.14);
        ctx.quadraticCurveTo(length*.31,length*.3,-length*.5,0);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-length*.7,length*.08);
        ctx.quadraticCurveTo(0,-length*.05,length*.57,-length*.13);
        ctx.stroke();
        ctx.restore();
      } else if (p.type === 'gear') {
        /* Шестерёнка: маленький зубчатый диск. */
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 0.15);
        ctx.strokeStyle = 'rgba(136,136,136,' + alpha + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.stroke();
        /* Зубья. */
        for (let t = 0; t < 6; t++) {
          const a = (t / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * p.size, Math.sin(a) * p.size);
          ctx.lineTo(Math.cos(a) * (p.size + 2), Math.sin(a) * (p.size + 2));
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.type === 'spray') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size + Math.hypot(p.vx, p.vy) * .85,
          p.size * .62, Math.atan2(p.vy, p.vx), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'shard') {
        /* Ошметок: крутящийся сколок плоти или металла. */
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 0.25);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-p.size, -p.size * 0.6);
        ctx.lineTo(p.size, -p.size * 0.2);
        ctx.lineTo(p.size * 0.3, p.size);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'oil') {
        /* Чёрная масляная капля. */
        ctx.fillStyle = 'rgba(26,26,26,' + alpha + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'spark') {
        /* Голубая искра. */
        ctx.strokeStyle = 'rgba(102,204,255,' + alpha + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x - p.size, p.y);
        ctx.lineTo(p.x + p.size, p.y);
        ctx.moveTo(p.x, p.y - p.size);
        ctx.lineTo(p.x, p.y + p.size);
        ctx.stroke();
      } else if (p.type === 'bolt') {
        /* Мини-молния: зигзаг вдоль направления полёта. */
        const len = p.size * 4;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.strokeStyle = 'rgba(160,230,255,' + alpha + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-len / 2, 0);
        ctx.lineTo(-len / 6, -p.size * 0.8);
        ctx.lineTo(len / 6, p.size * 0.8);
        ctx.lineTo(len / 2, 0);
        ctx.stroke();
        ctx.restore();
      } else if (p.type === 'spring') {
        /* Пружина: короткая зигзагообразная спираль. */
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 0.12);
        ctx.strokeStyle = 'rgba(200,204,210,' + alpha + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let k = 0; k < 5; k++) {
          const xx = (k % 2 ? 1 : -1) * p.size * 0.55;
          const yy = -p.size * 0.7 + k * (p.size * 0.35);
          if (k === 0) ctx.moveTo(xx, yy);
          else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
        ctx.restore();
      } else if (p.type === 'vortex') {
        /* Турбулентный вихрь выкат-пинка: вращающиеся дуги,
         * сжимающиеся и таящие вместе с жизнью частицы. */
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.maxLife - p.life) * 0.45);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha *= alpha*.85;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (1.4 - alpha * 0.6), 0.4, Math.PI * 1.3);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.6, Math.PI * 0.9, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(204,0,0,' + alpha + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // искры
    for (let i = 0; i < hitSparks.length; i++) {
      const s = hitSparks[i];
      const alpha = s.life / s.maxLife;
      ctx.strokeStyle = 'rgba(255,255,100,' + alpha + ')';
      ctx.lineWidth = 2;
      const r = s.size * (1 - alpha * 0.5);
      for (let j = 0; j < 6; j++) {
        const angle = (j / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(s.x + Math.cos(angle) * r * 0.3, s.y + Math.sin(angle) * r * 0.3);
        ctx.lineTo(s.x + Math.cos(angle) * r, s.y + Math.sin(angle) * r);
        ctx.stroke();
      }
    }
  }

  function drawHeads(ctx) {
    for (let i = 0; i < heads.length; i++) {
      const h = heads[i];
      if (h.skull) drawRemainsFrame(ctx,'bones',h.grounded?'skull_floor':'skull_air',
        h.x,h.y,h.bodyH,h.facing,h.rotation);
      else MK.Sprites?.drawPart?.(ctx,h.charId,h.grounded?'head_floor':'head_air',
        h.x,h.y,h.rotation,h.bodyH,h.facing,h.variant);
    }
  }

  function getShakeOffset() {
    return { x: screenShake.x, y: screenShake.y };
  }

  function clear() {
    skeletons.clear();
    clothingAsh.length=0;
    particles = [];
    hitSparks = [];
    heads = [];
    lightning = [];
    screenShake.intensity = 0;
    screenShake.x = 0;
    screenShake.y = 0;
  }

  return {
    addParticle: addParticle,
    addBloodSpray: addBloodSpray,
    addOilSpray: addOilSpray,
    addOilFountain: addOilFountain,
    addRobotGore: addRobotGore,
    addHeadBurst: addHeadBurst,
    addRobotSparks: addRobotSparks,
    addGore: addGore,
    addBloodFountain: addBloodFountain,
    addBloodRain: addBloodRain,
    addSeveredHead: addSeveredHead,
    addSeveredSkull,
    prepareRemains,
    showSkeleton,
    drawSkeleton,
    hasSkeleton,
    skeletonFrame,
    skeletonScale,
    addClothingAsh,
    drawAshGround,
    drawAshAir,
    addHitSpark: addHitSpark,
    addFeatherBurst,
    addLightning,
    drawLightning,
    shake: shake,
    updateParticles: updateParticles,
    updateShake: updateShake,
    drawParticles: drawParticles,
    drawHeads: drawHeads,
    getShakeOffset: getShakeOffset,
    clear: clear,
    setQuality: function(q) { maxParticles = (q==="low"?30:q==="medium"?80:200); },
    get particles() { return particles; },
    get heads() { return heads; }
  };
})();
