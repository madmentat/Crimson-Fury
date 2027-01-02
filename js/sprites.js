'use strict';
MK.Sprites = (() => {
  const root = 'assets/fighters/';
  const packs = new Map(), clocks = new WeakMap();
  const clipLengths = new WeakMap();
  const attackWindows = new WeakMap();
  const pending = new Map();
  const webPacks = globalThis.CrimsonAssets?.fighters;
  const lazy = !!webPacks && typeof Image !== 'undefined';

  function loadAtlas(url) {
    const image = new Image();
    image.src = url;
    return image.decode().then(() => image);
  }

  function appearance(id, variant=0) {
    return MK.localSprites?.characters[MK.localSprites.bindings[id]]?.appearances?.[variant];
  }

  function assetKey(id, variant=0) {
    return id + '|' + (appearance(id,variant) ? variant : 0);
  }

  function portraitUrl(id, variant=0) {
    const skin = MK.localSprites?.bindings[id];
    if (!skin) return null;
    const art = appearance(id,variant);
    const web = webPacks?.[skin];
    return (art?.portrait ? web?.[art.asset]?.portrait : web?.portrait)
      || root + skin + '/' + (art?.portrait || 'portrait.webp');
  }

  function loadFighter(id, variant=0) {
    const key = assetKey(id,variant);
    const skin = MK.localSprites.bindings[id];
    const data = MK.localSprites.characters[skin];
    const art = appearance(id,variant);
    const style = art ? variant : 0;
    const current = packs.get(id);
    if (current?.styles?.[style]) return Promise.resolve();
    if (pending.has(key)) return pending.get(key);
    const web = webPacks[skin];
    const {columns, width, height} = web;
    const pages = art?.images ? web[art.asset].pages : web.pages;
    const paths = {...data.images, ...art?.images};
    const task = Promise.all(pages.map(async page => {
      const atlas = await loadAtlas(page.url);
      return page.frames.map((path, i) => [path, {
        atlas, width, height, complete: true, x: (i % columns) * width, y: Math.floor(i / columns) * height
      }]);
    })).then(entries => {
      const frames = new Map(entries.flat());
      const images = Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, frames.get(path)]));
      const pack = packs.get(id) || {data,images,styles:[]};
      pack.styles[style] = images;
      if (style === 0) pack.images = images;
      packs.set(id,pack);
    }).finally(() => pending.delete(key));
    pending.set(key,task);
    return task;
  }

  function preload(ids, onReady, variants=[]) {
    const assets = new Map(ids.map((id,i) => [assetKey(id,variants[i]),[id,variants[i]]]));
    return Promise.all([...assets.values()].map(([id,variant]) => loadFighter(id,variant).then(() => onReady?.())));
  }

  function retain(ids) {
    for (const [id, pack] of packs) {
      if (ids.includes(id)) continue;
      packs.delete(id);
      for (const key of variantCache.keys()) {
        if (key.startsWith(pack.data.id + '|')) variantCache.delete(key);
      }
    }
  }

  function blitImage(ctx,img,x,y,w=img.width,h=img.height) {
    if (img.atlas) ctx.drawImage(img.atlas,img.x,img.y,img.width,img.height,x,y,w,h);
    else ctx.drawImage(img,x,y,w,h);
  }
  async function json(path) {
    const res = await fetch(root + path, {cache:'no-store'});
    if (!res.ok) throw Error(path + ' ' + res.status);
    return res.json();
  }
  async function load() {
    const local = location.protocol === 'file:' ? MK.localSprites : null;
    const bindings = local ? local.bindings : await json('bindings.json');
    await Promise.all(Object.entries(bindings).map(async ([key,id]) => {
      const data = local ? local.characters[id] : await json(id+'/character.json');
      const files = new Map();
      function readImage(path) {
        if (!files.has(path)) {
          files.set(path, new Promise(resolve => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => { console.warn('Не загружен кадр', image.src); resolve(null); };
            image.src = root + id + '/' + path;
          }));
        }
        return files.get(path);
      }
      const styles = await Promise.all((data.appearances || [{}]).map(async art =>
        Object.fromEntries(await Promise.all(Object.entries({...data.images, ...art.images})
          .map(async ([name,path]) => [name,await readImage(path)])))));
      packs.set(key,{data,images:styles[0],styles});
    }));
  }
  function clipLength(frames) {
    let total=clipLengths.get(frames);
    if (total===undefined) {
      total=frames.reduce((sum,frame)=>sum+frame.ticks,0);
      clipLengths.set(frames,total);
    }
    return total;
  }
  function frameAt(frames,tick,loop=false,duration=0) {
    const total = clipLength(frames);
    if (duration>0) tick = Math.floor(tick*total/duration);
    if (loop) tick %= total;
    for (const frame of frames) {
      if (tick < frame.ticks) return frame;
      tick -= frame.ticks;
    }
    return frames[frames.length-1];
  }
  // Изображение и фаза дискретны. Координаты плавно проходят через центры экспозиций.
  function sample(frames,tick,loop=false,duration=0,subtick=0) {
    const total=clipLength(frames);
    if(duration>0) {
      tick*=total/duration;
      subtick*=total/duration;
    }
    tick=Math.max(0,tick);
    if (!loop) subtick=Math.max(-tick,subtick);
    if(loop) tick%=total;
    let i=0;
    while(i<frames.length-1 && tick>=frames[i].ticks) tick-=frames[i++].ticks;
    const key=frames[i], delta=tick+.5+subtick-key.ticks/2;
    let j=i+(delta<0?-1:1);
    if(loop) j=(j+frames.length)%frames.length;
    const other=frames[j];
    if(!other || key===other) return key;
    const u=Math.min(1,2*Math.abs(delta)/(key.ticks+other.ticks));
    const weight=u*u*(3-2*u);
    function blend(a,b){
      const pose={...a};
      for(const axis of ['x','y']){
        const v=a[axis]||0;
        pose[axis]=v+((b[axis]||0)-v)*weight;
      }
      if(a.spear && b.spear){
        const [gx,gy,angle]=a.spear;
        const delta=Math.atan2(Math.sin(b.spear[2]-angle),Math.cos(b.spear[2]-angle));
        pose.spear=[gx,gy,angle+delta*weight];
        if (a.spearShift || b.spearShift) {
          const shift=a.spearShift||0;
          pose.spearShift=shift+((b.spearShift||0)-shift)*weight;
        }
      }
      if(a.partner && b.partner) pose.partner=blend(a.partner,b.partner);
      return pose;
    }
    return blend(key,other);
  }
  function attackWindow(frames) {
    if (attackWindows.has(frames)) return attackWindows.get(frames);
    const start=frames.findIndex(f=>f.phase==='active');
    const end=frames.findIndex(f=>f.phase==='recovery');
    const ticks=(from,to)=>frames.slice(from,to).reduce((n,f)=>n+f.ticks,0);
    const timing=start>0 && end>start ? [ticks(0,start),ticks(start,end),ticks(end)] : null;
    attackWindows.set(frames,timing);
    return timing;
  }
  function attackFrame(clip,a,t,subtick=0) {
    const frames=clip.frames, timing=attackWindow(frames);
    if(!timing) return sample(frames,t,false,a.startup+a.active+a.recovery,subtick);
    const [pre,hit,post]=timing;
    if(t<a.startup) return sample(frames,t*pre/a.startup,false,0,subtick*pre/a.startup);
    t-=a.startup;
    if(t<a.active) return sample(frames,pre+t*hit/a.active,false,0,subtick*hit/a.active);
    // The last recovery tick reaches the last drawing even in very short moves.
    const steps=Math.max(0,a.recovery-1);
    const rate=(post-1)/Math.max(1,steps);
    const elapsed=t-a.active;
    const recovery=elapsed<steps ? elapsed*rate : post-1;
    return sample(frames,pre+hit+recovery,false,0,subtick*rate);
  }

  function animationClock(f,name,clip,tick) {
    const walking=name==='walk' || name==='run' || name==='back';
    const previous=clocks.get(f);
    const recent=previous && tick>=previous.seen && tick-previous.seen<=4;
    if (previous?.name===name && tick>=previous.seen &&
        (!walking || (recent && previous.facing===f.facing))) {
      previous.seen=tick;
      if (previous.stride && walking) previous.stride.last=tick;
      return previous;
    }
    const oldStride=previous?.stride;
    let stride=null, start=tick;
    if (walking) {
      const length=clipLength(clip.frames);
      if (recent && oldStride && tick-oldStride.last<=4 && oldStride.facing===f.facing &&
          (oldStride.name==='back')===(name==='back')) {
        const phase=((Math.min(tick,oldStride.last+1)-oldStride.start)%oldStride.length)/oldStride.length;
        start-=phase*length;
      }
      stride={name,start,length,last:tick,facing:f.facing};
    } else if (name==='idle' && recent) {
      stride=oldStride;
    }
    const clock={name,tick:start,seen:tick,facing:f.facing,stride};
    clocks.set(f,clock);
    return clock;
  }

  function select(f,data,tick,subtick=0) {
    if (f.aerialPose && !f.isDead) {
      const image=data.images[f.aerialPose]?f.aerialPose:f.aerialPose==='fall_back'?'down_flat':'hit_face';
      return {image:data.images[image]?image:'idle',spear:data.imageLayout?.[image]?.spear};
    }
    if (f.spearCatch>0 && (f.state==='idle' || f.state==='walk') && data.images.catch) {
      return {image:'catch',spear:data.imageLayout?.catch?.spear};
    }
    let name=f.state, duration=0;
    if (name==='knockdown' && f.hitBy?.backFall && (!f.finishPose || f.finishPose==='lie')) {
      const image=f.airborne?'fall_back':'down_flat';
      if (data.images[image]) return {image};
    }
    if((name==='knockdown' || name==='hitstun') && f.hitBy?.thrown && !f.finishPose && data.images.fall_back){
      const slam=f.hitBy.throwStyle==='slam';
      return {image: !f.airborne || (slam && !f.throwImpactPending) ? 'down_flat'
        : slam && data.images.inverted ? 'inverted' : 'fall_back'};
    }
    if(f.isDead){
      if(f.finishPose==='beheaded' && data.animations.beheaded_body)
        return sample(data.animations.beheaded_body.frames,f.collapseTick || 0,false,0,subtick);
      if(f.collapsing){
        /* Заваливание после истечения окна добивания: у монх/священника
           клип 'finish' и есть заваливание (dizzy->kneel->sit->down_flat),
           у остальных клип 'finisher' — падение на землю. */
        const fin=data.animations.finish;
        name=(fin && fin.frames[0] && fin.frames[0].image==='dizzy') ? 'finish' : 'finisher';
      } else if(f.finishPose){
        const poseAnim={stand:'dizzy',kneel:'kneel',lie:'lie',beheaded:'beheaded_body'}[f.finishPose];
        name=(poseAnim && data.animations[poseAnim]) ? poseAnim : 'finisher';
      } else name='finisher';
    }
    else if(f.spriteWinner) name='victory';
    else if(name==='fatality') name=data.animations.finish ? 'finish' : 'idle';
    else if(name==='attack'){
      clocks.delete(f);
      const id=Object.keys(f.char.attacks).find(k=>f.char.attacks[k]===f.currentAttack);
      /* воздушные атаки: если боец в воздухе, используем air_* анимации */
      if(f.y < MK.GROUND && data.animations){
        const airMap={HP:'air_hammer',LP:'air_straight',H:'air_high',MP:'air_double',K:'air_double',L:'air_double',special:'air_double'};
        const airName=data.airAttacks?.[id] || airMap[id];
        if(airName && data.animations[airName]){
          const clip=data.animations[airName];
          if(clip) return attackFrame(clip,f.currentAttack,f.attackFrame,subtick);
        }
      }
      const rear = id==='LP' && f.lastLead===false && data.animations.jab_rear;
      const clip=rear || data.animations[data.attacks[id]];
      if(clip) return attackFrame(clip,f.currentAttack,f.attackFrame,subtick);
    } else if(name==='super'){
      const moves=f.char.supS;
      name=Object.keys(moves).find(k=>moves[k].atk===f.currentAttack);
      duration=moves[name]?.duration || 60;
      name=data.supers?.[name] || name;
    } else if(name==='throw'){
      name=throwClipName(f,data) || 'throw';
    } else if(name==='walk' && f.blocking) name=f.blockLow?'low_block':'back';
    else if(name==='crouch' && f.blocking && f.blockLow) name='low_block';
    else if(name==='blockstun' && f.blockStunLow)
      name=data.animations.blockstun_low?'blockstun_low':'low_block';
    else if((name==='idle' || name==='jump') && f.y<MK.GROUND) name='jump';
    else if(name==='idle' && f.landLag>0 && data.animations.landing) name='landing';
    else if(name==='getup'){
      const getup=data.animations.getup, rise=data.animations.rise;
      if(getup && getup.frames && getup.frames[0] && getup.frames[0].image==='down_flat') name='getup';
      else if(rise) name='rise';
    }
    else if(name==='breaker') name=data.animations.parry ? 'parry' : 'idle';
    else if(name==='knockdown' && f.hitBy && f.hitBy.sweep && data.animations.fall_sweep) name='fall_sweep';
    else if(name==='hitstun' && f.hitBy && data.animations){
      /* вариации hitstun в зависимости от типа атаки */
      if(f.hitBy.legContact) name=f.hitBy.heightRange==='high'?'hit_face':'leg_recoil';
      else if(f.hitBy.punch && data.animations[f.hitBy.punch]) name=f.hitBy.punch;
      else if(f.hitBy.heightRange==='low' && data.animations.leg_recoil) name='leg_recoil';
      else if(f.hitBy.launch && f.hitBy.launch<0 && data.animations.fall_uppercut) name='fall_uppercut';
    }
    const clip=data.animations[name] || data.animations.idle;
    const clock=animationClock(f,name,clip,tick);
    if(duration) {
      const a=f.currentAttack;
      return attackFrame(clip,{...a,recovery:Math.max(1,duration-a.startup-a.active)},duration-f.stateTimer,subtick);
    }
    if(name==='jump') {
      const speed=f.jumpSpeed || Math.abs(MK.JUMP_VY);
      const gravity=f.mass==null ? MK.GRAVITY : MK.gravityFor(f.mass)*(f.physics?.gravityScale??1);
      return sample(clip.frames,f.vy+speed,false,2*speed,subtick*gravity);
    }
    if(name==='landing') return sample(clip.frames,MK.LAND_LAG-f.landLag,false,MK.LAND_LAG-1,subtick);
    if(f.state==='getup' && f.stateTimer>0)
      return sample(clip.frames,MK.GETUP_TICKS-f.stateTimer,false,MK.GETUP_TICKS-1,subtick);
    if(f.state==='throw' && f.throwDuration>0)
      return sample(clip.frames,f.throwDuration-f.stateTimer,false,f.throwDuration,subtick);
    if(name==='victory' && !clip.loop){
      const el=tick-clock.tick;
      const total=clip.frames.reduce((s,fr)=>s+(fr.ticks||0),0);
      if(el>=total){
        /* Победная поза держится до конца анонса победы. Замороженный
           манекен выглядит зависанием — добавляем дыхание (±1.5 px). */
        const fr=clip.frames[clip.frames.length-1];
        return Object.assign({},fr,{y:(fr.y||0)+Math.sin((el-total+subtick)/16)*1.5});
      }
    }
    return sample(clip.frames,tick-clock.tick,clip.loop,0,Math.max(clock.tick-tick,subtick));
  }

  /* Парная анимация броска. Оба бойца синхронизированы по общему таймеру
   * броска (elapsed = throwDuration - stateTimer у бросающего), поэтому
   * позиция в клипе вычисляется ОДИН раз и используется для обеих поз. */
  function pairedElapsed(thrower,victim) {
    if(thrower.state==='throw' && thrower.throwDuration>0)
      return thrower.throwDuration - thrower.stateTimer;
    if(victim && victim.state==='thrown' && victim.grabbedBy &&
       victim.grabbedBy.throwDuration>0)
      return victim.grabbedBy.throwDuration - victim.grabbedBy.stateTimer;
    return -1;
  }
  function throwClipName(thrower,data) {
    const style=thrower.throwMotion?.style || (thrower.throwKind==='toss' ? 'toss' : 'trip');
    const requested=MK.THROW_MOVES[style].clip;
    return [requested,'throw_trip','throw_shoulder'].find(name=>data.animations[name]);
  }
  function selectPaired(thrower,victim,data,tick,subtick=0) {
    if(thrower.state!=='throw' && !(victim && victim.state==='thrown')) return null;
    const clip = data.animations[throwClipName(thrower,data)];
    if(!clip || !clip.paired) return null;
    const total = clipLength(clip.frames);
    const elapsed = pairedElapsed(thrower,victim);
    if(elapsed<0) return null;
    /* клип создан под длительность броска (58/50 кадров), а его суммарные
       ticks ≈ duration — масштабируем позицию, если длительности не совпали */
    const dur = (thrower.throwDuration>0?thrower.throwDuration:total);
    return {frame:sample(clip.frames,elapsed,false,dur,subtick),clip,elapsed};
  }
  /* -------------------- палитровые варианты (второй игрок) --------------------
   * При бое одного персонажа против такого же второй игрок получает
   * альтернативную палитру одежды. Подмена попиксельная по HSL-окнам
   * с сохранением затенения (L), результат кэшируется на (персонаж,
   * картинка, вариант). Ассеты не перерисовываются.
   *   gopnik: костюм -> синий «Речфлот»; priest: ряса -> чернее;
   *   monk: мантия -> рыжая/шафран; yumi/kenji — «для полноты».
   *   robot (БОСТОН): зеркальный бой должен читаться сразу —
   *   основная броня второго игрока -> лимонно-жёлтая, дополнительные
   *   детали (тёмно-серые панели, полосы/пояс, глаз-линза) -> лаймовые. */
  const VARIANT_RULES = {
    gopnik: [{ when: (h, s, l) => s < 0.30 && l > 0.03 && l < 0.55, set: { h: 215, s: 0.45 } }],
    priest: [{ when: (h, s, l) => l < 0.6 && s > 0.08 && ((h > 240 && h < 345) || (h >= 345 && h < 360) || (h < 20 && s > 0.12)),
               set: (h, s, l) => ({ s: 0.32, l: l * 0.62 }) }],
    monk:   [{ when: (h, s, l) => s > 0.3 && (h > 330 || h < 25), set: { h: 28 } }],
    yumi:   [{ when: (h, s, l) => s > 0.25 && h > 290 && h < 350, set: { h: 175 } }],
    kenji:  [{ when: (h, s, l) => s > 0.25 && h > 200 && h < 260, set: { h: 345 } }],
    robot: [
      /* оранжевые полосы/пояс -> ярко-лаймовый */
      { when: (h, s, l) => s > 0.45 && h >= 10 && h <= 50, set: { h: 92, s: 0.85 } },
      /* глаз-линза (циан) -> зелёное свечение */
      { when: (h, s, l) => s > 0.45 && h > 170 && h < 215, set: { h: 100, s: 0.90 } },
      /* светлая броня (беж/серый, светлые тона) -> лимонный жёлтый */
      { when: (h, s, l) => s <= 0.45 && l >= 0.55, set: { h: 54, s: 0.80 } },
      /* средняя броня -> тёмный лимон (затенение сохраняется) */
      { when: (h, s, l) => s <= 0.45 && l >= 0.30, set: { h: 54, s: 0.65 } },
      /* тёмные панели, стыки, ботинки -> лаймово-оливковый */
      { when: (h, s, l) => l < 0.30, set: { h: 88, s: 0.45 } }
    ]
  };
  const variantCache = new Map();
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    let h = 0, s = 0;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t) => {
      t = ((t % 1) + 1) % 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
  }
  function recolor(img, variant, charId) {
    const rules = charId === 'tlauikol' && variant === 2 ? [
      { when: (h,s,l) => (h>340 || h<14) && s>.35, set: (h,s,l) => ({h:210,s:.15,l:l*.51}) }
    ] : charId === 'robot' && variant === 2 ? [
      { when: (h, s, l) => s > .4 && h >= 10 && h <= 55, set: { h: 285, s: .72 } },
      { when: (h, s, l) => l >= .22, set: (h,s,l) => ({ h: 175, s: .57, l: l * .87 }) },
      { when: () => true, set: { h: 192, s: .49 } }
    ] : (VARIANT_RULES[charId] || []);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    blitImage(x,img,0,0);
    const id = x.getImageData(0, 0, c.width, c.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) continue;
      const hsl = rgb2hsl(d[i], d[i + 1], d[i + 2]);
      let nh = hsl[0], ns = hsl[1], nl = hsl[2];
      for (let k = 0; k < rules.length; k++) {
        const rule = rules[k];
        if (!rule.when(hsl[0], hsl[1], hsl[2])) continue;
        const set = typeof rule.set === 'function' ? rule.set(hsl[0], hsl[1], hsl[2]) : rule.set;
        if (set.h != null) nh = set.h;
        if (set.s != null) ns = set.s;
        if (set.l != null) nl = set.l;
        break;
      }
      if (nh !== hsl[0] || ns !== hsl[1] || nl !== hsl[2]) {
        const rgbv = hsl2rgb(nh, ns, nl);
        d[i] = rgbv[0]; d[i + 1] = rgbv[1]; d[i + 2] = rgbv[2];
      }
    }
    x.putImageData(id, 0, 0);
    return c;
  }
  /* Картинка пака с учётом варианта бойца (f.variant). */
  function imgOf(pack, f, name) {
    const v = (f && f.variant) || 0;
    const id = pack.data && pack.data.id;
    const art = pack.data?.appearances?.[v];
    const base = (pack.styles?.[v] || pack.images)[name];
    const special = id==='tlauikol' && v===2 && name.startsWith('jaguar_');
    if (!base || art || !v || (!special && !VARIANT_RULES[id])) return base || null;
    const key = id + '|' + name + '|' + v;
    let c = variantCache.get(key);
    if (!c) { c = recolor(base, v, id); variantCache.set(key, c); }
    return c;
  }
  /* Отладка: какой кадр клипа и сколько уже идёт (для тестов «стойка дважды»). */
  function debugClip(f, tick) {
    const pack = packs.get(f.char.id);
    if (!pack) return null;
    const frame = select(f, pack.data, tick);
    const clock = clocks.get(f);
    return { image: frame.image, name: clock ? clock.name : null, elapsed: clock ? tick - clock.tick : -1 };
  }
  // Weapon coordinates are authored on the same drawing as the hands.
  function spritePoint(data,pose,scale,x,y) {
    const layout=data.imageLayout?.[pose.image];
    const [ax,ay]=pose.anchor || layout?.anchor || data.anchor;
    const size=scale*(layout?.scale??1);
    return [(pose.x||0)*scale+(x-ax)*size,(pose.y||0)*scale+(y-ay)*size];
  }
  function getSpear(data,pose,scale) {
    const [gx,gy,angle]=pose.spear;
    const [x,y]=spritePoint(data,pose,scale,gx,gy);
    return {x,y,angle,size:scale*data.height/122,broad:data.id==='sigrun',shift:pose.spearShift||0};
  }
  const spearTip=92, spearButt=-54;
  function drawSpear(ctx,pole,x,y) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(pole.angle);
    ctx.scale(pole.size,pole.size);
    if (pole.shift) ctx.translate(pole.shift,0);
    ctx.lineCap='round';
    const stroke=(color,width,x1,x2,y=0)=>{
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
      ctx.moveTo(x1,y);ctx.lineTo(x2,y);ctx.stroke();
    };
    stroke('#251b18',6,spearButt,spearTip-20);
    stroke('#916241',3.8,spearButt,spearTip-20);
    stroke('#d6a86a',.9,spearButt,spearTip-20,-1.2);
    stroke('#50382b',5.2,-12,8);
    stroke('#a47d54',1,-11,8,-1.5);
    stroke('#c8954e',5.2,spearTip-27,spearTip-18);
    stroke('#9a7951',5.2,spearButt,spearButt+4);
    ctx.fillStyle='#192127';
    const blade=pole.broad?10:6;
    ctx.beginPath();ctx.moveTo(spearTip-24,0);ctx.lineTo(spearTip-17,-blade);
    ctx.lineTo(spearTip,0);ctx.lineTo(spearTip-17,blade);ctx.closePath();ctx.fill();
    ctx.fillStyle='#d2e0d9';
    ctx.beginPath();ctx.moveTo(spearTip-21,0);ctx.lineTo(spearTip-16,-4.5);
    ctx.lineTo(spearTip-1,0);ctx.closePath();ctx.fill();
    ctx.fillStyle='#708792';
    ctx.beginPath();ctx.moveTo(spearTip-21,0);ctx.lineTo(spearTip-1,0);
    ctx.lineTo(spearTip-16,4.5);ctx.closePath();ctx.fill();
    ctx.restore();
  }

  function weaponPose(f) {
    const skin=MK.localSprites?.bindings[f.char.id];
    const data=MK.localSprites?.characters[skin] || packs.get(f.char.id)?.data;
    if(!data) return null;
    const pose=select(f,data,0);
    return {data,pose,scale:(f.char.bodyH||120)/data.height*(pose.scale??1)};
  }
  function contactRect(f) {
    const current=weaponPose(f);
    if(!current) return null;
    const {data,pose,scale}=current;
    let start,end,radius=5;
    if(pose.spear){
      const {x,y,angle,size,shift}=getSpear(data,pose,scale);
      start=[x,y];
      const reach=(spearTip+shift)*size;
      end=[x+Math.cos(angle)*reach,y+Math.sin(angle)*reach];
    }else if(pose.edge){
      const [x1,y1,x2,y2,margin]=pose.edge;
      start=spritePoint(data,pose,scale,x1,y1);
      end=spritePoint(data,pose,scale,x2,y2);
      radius=margin??radius;
    }else return null;
    const [sx,sy]=start,[ex,ey]=end;
    const ax=f.x+f.facing*sx,bx=f.x+f.facing*ex;
    const ay=f.y+sy,by=f.y+ey;
    return {x:Math.min(ax,bx)-radius,y:Math.min(ay,by)-radius,
      w:Math.abs(bx-ax)+2*radius,h:Math.abs(by-ay)+2*radius,
      edge:{ax,ay,bx,by,radius}};
  }
  function muzzle(f) {
    const current=weaponPose(f);
    if(!current) return null;
    const {data,pose,scale}=current;
    const point=data.imageLayout?.[pose.image]?.muzzle;
    if(!point) return null;
    const [x,y]=spritePoint(data,pose,scale,...point);
    return {x:f.x+f.facing*x,y:f.y+y};
  }
  // Keep the drawing's proportions separate from the clip's movement.
  function drawPoseImage(ctx,data,img,name,pose,scale,x=0,y=0) {
    const layout=data.imageLayout?.[name];
    const [ax,ay]=pose.anchor || layout?.anchor || data.anchor;
    const size=scale*(layout?.scale??1);
    if(pose.spear){
      const pole=getSpear(data,pose,scale);
      drawSpear(ctx,pole,pole.x-(pose.x||0)*scale+x,pole.y-(pose.y||0)*scale+y);
    }
    blitImage(ctx,img,x-ax*size,y-ay*size,img.width*size,img.height*size);
    if (pose.cross) {
      const [gx,gy,angle]=pose.cross;
      ctx.save();
      ctx.translate(x+(gx-ax)*size,y+(gy-ay)*size);
      ctx.rotate(angle);
      const propSize=scale*data.height/130;
      ctx.scale(propSize,propSize);
      ctx.lineCap='round';
      ctx.beginPath();
      ctx.moveTo(0,4);ctx.lineTo(0,-29);
      ctx.moveTo(-5,-24);ctx.lineTo(5,-24);
      ctx.moveTo(-11,-17);ctx.lineTo(11,-17);
      ctx.moveTo(-6,-8);ctx.lineTo(6,-5);
      ctx.strokeStyle='#4b271c';ctx.lineWidth=5;ctx.stroke();
      ctx.strokeStyle='#ffdc87';ctx.lineWidth=2.8;ctx.stroke();
      ctx.restore();
    }
  }
  function draw(ctx,f,tick,flash,subtick=0) {
    const pack=packs.get(f.char.id);
    if(!pack) return false;
    const {data}=pack, frame=select(f,data,tick,subtick);
    const img=imgOf(pack,f,frame.image);
    if(!img) return false;
    const scale=(f.char.bodyH||120)/data.height*(frame.scale??1);
    ctx.save();
    if(data.facing==='left') ctx.scale(-1,1);
    const liveThrow = f.state==='throw' && f.throwMotion;
    const x = liveThrow ? 0 : (frame.x||0);
    const y = liveThrow ? 0 : (frame.y||0);
    if(frame.flip){ctx.translate(2*x*scale,0);ctx.scale(-1,1);}
    if(flash && !(MK.Renderer && MK.Renderer.lowPerf && MK.Renderer.lowPerf())) ctx.filter='brightness(1.9)';
    drawPoseImage(ctx,data,img,frame.image,f.spearRecall && frame.spear?{...frame,spear:null}:frame,scale,x*scale,y*scale);
    const shackle=data.imageLayout?.[frame.image]?.shackle;
    if (shackle && data.id==='tlauikol' &&
        (f.state==='fatality' ? !frame.hideShackle : !f.shackleTimer && f.currentAttack?.projectileStyle!=='jaguar')) {
      const [sx,sy]=spritePoint(data,frame,scale,...shackle);
      const swing=Math.sin((tick+subtick)*.37)*(f.state==='run'?8:2);
      ctx.beginPath();
      ctx.moveTo(sx-3,sy);
      ctx.lineTo(sx+4,sy+1);
      ctx.lineTo(sx+5+swing,sy+6);
      ctx.strokeStyle='#302325';ctx.lineWidth=3.5;ctx.stroke();
      ctx.strokeStyle='#c2a079';ctx.lineWidth=1.5;ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(sx+5+swing,sy+7,2.7,2.2,-.25,0,Math.PI*2);
      ctx.fillStyle='#5e5656';ctx.fill();
    }
    ctx.restore();
    return true;
  }
  /* Парный рендер броска: рисует И бросающего, И схваченного с их
   * позами из paired-клипа. Возвращает true, если нарисовал. */
  function drawPaired(ctx,thrower,victim,tick,flash,position=thrower,partnerPosition=victim,subtick=0) {
    const packT=packs.get(thrower.char.id), packV=packs.get(victim.char.id);
    if(!packT || !packV) return false;
    const sel=selectPaired(thrower,victim,packT.data,tick,subtick);
    if(!sel) return false;
    const frame=sel.frame;
    const flashT=thrower.flashTimer>0 && thrower.flashTimer%4<2;
    const flashV=victim.flashTimer>0 && victim.flashTimer%4<2;
    /* обе позы рисуются В СИСТЕМЕ КООРДИНАТ БРОСАЮЩЕГО: renderer уже
       выполнил translate(thrower.x, thrower.y) и scale при facing===-1.
       Позиции из клипа заданы в пикселях холста 384×320 относительно
       точки схватки (бросающий слева, схваченный справа). Отражение каждой позы применяется относительно её опоры. */
    const partner=frame.partner || {image:'hit_body',flip:true};
    const imageT=imgOf(packT,thrower,frame.image);
    const nameV=resolvePoseName(packV,partner.image);
    const imageV=imgOf(packV,victim,nameV);
    if(!imageT || !imageV) return false;
    const live=!!thrower.throwMotion;
    const drawPose=function(f,pack,pose,img,name,flashSelf){
      const scale=(f.char.bodyH||120)/pack.data.height*(pose.scale??1);
      const px=live ? (f===thrower?0:(partnerPosition.x-position.x)*thrower.facing) : (pose.x||0)*scale;
      const py=live ? (f===thrower?0:partnerPosition.y-position.y) : (pose.y||0)*scale;
      ctx.save();
      ctx.translate(px,py);
      if(flashSelf && !(MK.Renderer && MK.Renderer.lowPerf && MK.Renderer.lowPerf())) ctx.filter='brightness(1.9)';
      if(pose.flip) ctx.scale(-1,1);
      drawPoseImage(ctx,pack.data,img,name,pose,scale);
      ctx.restore();
    };
    if(frame.behind) drawPose(victim,packV,partner,imageV,nameV,flashV);
    drawPose(thrower,packT,frame,imageT,frame.image,flashT);
    if(!frame.behind) drawPose(victim,packV,partner,imageV,nameV,flashV);
    return true;
  }
  /* Парное фаталити: кадр клипа finisher содержит позу победителя и позу
     жертвы (partner). Каждый боец рисуется НА СВОЁМ МЕСТЕ (его x,y), а
     смещения поз клипа трактуются как перемещение относительно первого
     кадра: перед фаталити бойцы остаются там, где стояли, и двигаются
     только если это подразумевает сама хореография. При зеркале сцены
     смещения и позы отражаются на месте. */
  /* Клип фаталити может ссылаться на позы, которых нет у пака жертвы
   * (у гопника/робота нет hit_face, hit_torso, sit, dizzy...). Раньше
   * drawPose молча пропускал отсутствующую картинку — фигурка жертвы
   * «мигала», а колокол с душой не рисовались вовсе (условие по hit_face).
   * Теперь каждая поза падает по цепочке визуально близких кадров. */
  const POSE_FALLBACKS = {
    hit_face:  ['hit_head', 'hit_body', 'idle'],
    hit_head:  ['hit_face', 'hit_body', 'idle'],
    hit_torso: ['hit_body', 'idle'],
    hit_body:  ['hit_head', 'idle'],
    dizzy:     ['hit_head', 'hit_body', 'idle'],
    sit:       ['kneel', 'down_flat', 'hit_body'],
    kneel:     ['down_flat', 'hit_body'],
    down_flat: ['kneel', 'hit_body']
  };
  function resolvePoseName(pack, name) {
    if (pack.images[name]) return name;
    const fb = POSE_FALLBACKS[name];
    if (fb) for (let i = 0; i < fb.length; i++) if (pack.images[fb[i]]) return fb[i];
    return null;
  }
  function drawFinisher(ctx,winner,loser,tick,duration,mirror,subtick=0) {
    const packT=packs.get(winner.char.id), packV=packs.get(loser.char.id);
    if(!packT || !packV) return false;
    const clip=packT.data.animations && packT.data.animations.finisher;
    if(!clip || !clip.paired) return false;
    const frame=sample(clip.frames,tick,false,duration,subtick);
    if(!frame) return false;
    const frame0=clip.frames[0]||frame;
    const partner=frame.partner || {image:'hit_body',flip:true};
    const partner0=frame0.partner || partner;
    /* Смещения считаем в полных масштабах поз (с учётом pose.scale). */
    const wScale=(winner.char.bodyH||120)/packT.data.height*(frame.scale??1);
    const vScale=(loser.char.bodyH||120)/packV.data.height*(partner.scale??1);
    const dir=mirror?-1:1;
    const wmx=((frame.x||0)-(frame0.x||0))*wScale*dir;
    const wmy=((frame.y||0)-(frame0.y||0))*wScale;
    const vmx=((partner.x||0)-(partner0.x||0))*vScale*dir;
    const vmy=((partner.y||0)-(partner0.y||0))*vScale;
    const drawAnchored=function(f,pack,pose,baseX,baseY,moveX,moveY){
      const name=resolvePoseName(pack,pose.image);
      const img=imgOf(pack,f,name);
      if(!img) return;
      const scale=(f.char.bodyH||120)/pack.data.height*(pose.scale??1);
      ctx.save();
      ctx.translate(baseX+moveX,baseY+moveY);
      if(mirror) ctx.scale(-1,1);
      if(pose.flip) ctx.scale(-1,1);
      drawPoseImage(ctx,pack.data,img,name,pose,scale);
      ctx.restore();
    };
    const solar = frame.sun && typeof StillSun !== 'undefined' && StillSun.sample(clip.frames, tick);
    const drawVictim = () => {
      if (solar && StillSun.hidden(solar.kind)) return;
      const paint = () => drawAnchored(loser,packV,partner,loser.x,loser.y,vmx,vmy);
      if (solar && solar.kind === 'heat') StillSun.heatedBody(ctx, solar.progress, paint);
      else paint();
    };
    if(frame.behind) drawVictim();
    drawAnchored(winner,packT,frame,winner.x,winner.y,wmx,wmy);
    if(!frame.behind) drawVictim();
    if (solar) {
      StillSun.draw(ctx, solar, winner.x + wmx, winner.y + wmy,
        loser.x, loser.y - loser.char.bodyH * .45, winner.char.bodyH, dir, loser.y, loser.char.oil);
    }
    if(frame.bell && typeof lastBell==='function'){
      /* Сам колокол — векторный, картинки не требует. «Душа» — оверлей
       * кадра hit_face жертвы; если такой позы в паке нет, берём любую
       * из цепочки замен, чтобы душа уходила у всех бойцов. Колокол
       * привязан к ТЕКУЩЕЙ позиции жертвы, а не к середине экрана. */
      const ghostName=resolvePoseName(packV,'hit_face');
      const ghost=ghostName?imgOf(packV,loser,ghostName):null;
      ctx.save();
      ctx.translate(loser.x+vmx,loser.y+vmy);
      if(mirror) ctx.scale(-1,1);
      ctx.scale(vScale,vScale);
      lastBell(ctx,frame.bell,ghost);
      ctx.restore();
    }
    return true;
  }
  /* Отдельная часть спрайта (например, отрубленная голова) в мировых
   * координатах. bodyH задаёт тот же масштаб, что и у бойца. */
  function drawPart(ctx,charId,imageName,x,y,rotation,bodyH,facing,variant=0) {
    const pack=packs.get(charId);
    if(!pack) return false;
    const img=imgOf(pack,{variant},imageName);
    if(!img) return false;
    const scale=((bodyH||pack.data.height)/pack.data.height);
    const [ax,ay]=pack.data.anchor;
    ctx.save();
    ctx.translate(x,y);
    if(rotation) ctx.rotate(rotation);
    if(facing===-1) ctx.scale(-1,1);
    blitImage(ctx,img,-ax*scale,-ay*scale,img.width*scale,img.height*scale);
    ctx.restore();
    return true;
  }
  const ready = !lazy && typeof Image!=='undefined' && typeof location!=='undefined' ? load().catch(console.error) : null;
  return {ready,lazy,preload,retain,appearance,assetKey,portraitUrl,blitImage,draw,drawPaired,drawFinisher,drawPart,drawPoseImage,drawSpear,contactRect,muzzle,frameAt,sample,attackFrame,select,selectPaired,debugClip,packs};
})();
