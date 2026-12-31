'use strict';
// Общий слой для боя и просмотра. Координаты в пикселях 960 × 540.
// Движение зависит только от времени сцены, без игрового генератора случайных чисел.
const StageAmbience = (() => {
  const {sin, cos, PI, abs} = Math;
  const wrap = (v, n) => v - n * Math.floor(v / n);
  const noise = i => wrap(sin(i * 127.1 + 31.7) * 43758.5453, 1);
  const loopX = x => wrap(x + 36, 1032) - 36;

  function dot(c,x,y,r,color,alpha) {
    c.globalAlpha=alpha;
    c.fillStyle=color;
    c.beginPath();
    c.arc(x,y,r,0,2*PI);
    c.fill();
  }

  function paper(c,x,y,a,size,bag) {
    c.save();
    c.translate(x,y);
    c.rotate(a);
    c.scale(size, size*(.68+.26*cos(a*3)));
    c.globalAlpha=bag ? .67:.57;
    c.fillStyle=bag?'#cedfeb':'#c3b9ab';
    c.strokeStyle='#e2f6ff';
    c.lineWidth=.85;
    c.beginPath();
    if(bag){
      // Две ручки и смятые края пакета.
      c.moveTo(-11,-9);
      c.lineTo(-6,-12); c.lineTo(-4,-4); c.lineTo(5,-5);
      c.lineTo(6,-13); c.lineTo(10,-11);
      c.quadraticCurveTo(8,-5,13,4);
      c.lineTo(10,12); c.lineTo(4,10); c.lineTo(-8,13);
      c.quadraticCurveTo(-14,8,-11,-9);
    }else{
      c.moveTo(-9,-5); c.lineTo(-2,-3); c.lineTo(9,-6);
      c.lineTo(7,4); c.lineTo(-1,6); c.lineTo(-8,3);
    }
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle='#74879b';
    c.beginPath(); c.moveTo(-8,-4); c.lineTo(-1,1);
    c.lineTo(bag?-6:6,bag?10:4); c.fill();
    c.restore();
  }

  function roof(c,t,shift,camera=0){
    const gust=29*sin(1.7*t)+11*sin(3.1*t);
    for(let i=0;i<6;i++){
      const bag=i===0, phase=i*7.3+t*(1.9+noise(i));
      const x=loopX(820+noise(i+9)*1000-(bag?109:137+i*13)*t+gust);
      const lift=(.5+.5*sin(phase*.47))**2;
      const y=shift+391+noise(i+21)*31-lift*(bag?161:94)-abs(sin(phase))*25;
      paper(c,x,y,bag ? .45*sin(phase)+.8*t:phase*1.6,bag?1:.45+.35*noise(i),bag);
    }
    // Короткий всплеск и расходящаяся по мокрому полу рябь.
    c.strokeStyle='#b9daef';
    for(let i=0;i<32;i++){
      const age=t*(1.1+noise(i))+i*.719;
      const u=wrap(age,1), id=83*Math.floor(age)+i;
      const x=wrap(noise(id)*960-camera,960), y=shift+410+noise(id+37)*(126-shift);
      c.globalAlpha=.48*(1-u)**2;
      c.lineWidth=.75;
      c.beginPath(); c.ellipse(x,y,1+11*u,.5+2*u,0,0,PI*2); c.stroke();
      if(u<.36){
        const h=21*u*(1-u/.36);
        c.beginPath(); c.moveTo(x-13*u,y-h); c.lineTo(x,y);
        c.lineTo(x+7*u,y-h*1.5); c.stroke();
      }
    }
  }

  function drawLayer(c,id,layer,t,camera){
    if(id==='nordic_fjord' && layer==='water') fjordRipples(c,t,camera);
  }

  function fjordRipples(c,t,camera){
    c.save();
    c.lineWidth=.7;
    c.strokeStyle='#a4cdda';
    for(let i=0;i<22;i++){
      const z=noise(i+721), v=wrap(t*(.14+z*.12)+noise(i+623),1);
      const x=loopX(1100*noise(i+692)-camera*.38+20*v);
      const y=323+z*86+sin(t*.72+i)*1.8;
      c.globalAlpha=(.07+.12*z)*sin(PI*v);
      c.beginPath();
      c.moveTo(x,y);
      c.lineTo(x+7+26*z,y);
      c.stroke();
    }
    c.restore();
  }

  function torch(c,t,p,shift){
    const scale=(p.scale||1)/2;
    const x=p.x/2+(p.flame[0]-p.anchor[0])*scale;
    const y=Math.min(436,shift+p.y/2)+(p.flame[1]-p.anchor[1])*scale;
    c.save();
    const pulse=.74+.13*sin(t*9+x*.037)+.07*cos(t*13);
    const halo=c.createRadialGradient(x,y-6,1,x,y-5,46);
    halo.addColorStop(0,'rgba(255,172,78,.39)');
    halo.addColorStop(.37,'rgba(248,130,44,.16)');
    halo.addColorStop(1,'rgba(248,130,44,0)');
    c.globalAlpha=pulse;
    c.fillStyle=halo;
    c.fillRect(x-46,y-51,92,92);
    const colors=['#c05021','#ffa13e','#ffdd8a'];
    for(let i=0;i<colors.length;i++){
      const w=9-i*2.2, h=19-i*4+4*sin(t*10+i*1.4+x*.15);
      const bend=4*sin(t*11+i+x*.16)-i;
      c.fillStyle=colors[i];
      c.beginPath();
      c.moveTo(x-w,y+2);
      c.bezierCurveTo(x-w-2,y-h*.41,x+bend+2,y-h*.56,x+bend,y-h);
      c.bezierCurveTo(x+w+4,y-h*.56,x+w-1,y-h*.28,x+w,y+2);
      c.closePath();
      c.fill();
    }
    source(c,t+x*.08,x,y-4,true,4.6);
    c.restore();
  }

  function forge(c,t){
    for(let i=0;i<29;i++){
      const p=t*1.7+i*3, z=noise(i);
      const x=loopX(1000*noise(i+88)+t*(16+z*38)+10*sin(p));
      const y=wrap(560*noise(i+122)-t*(21+z*22)+6*cos(p),560)-10;
      c.globalAlpha=.32+.27*sin(p);
      c.fillStyle=i%3?'#3a2925':'#ffd89c';
      c.fillRect(x,y,1.3+2*z,1.2);
    }
  }

  function source(c,t,x,y,fire,period){
    const age=t/period+.12;
    const seed=41*Math.floor(age);
    for(let i=0;i<(fire?13:24);i++){
      const u=fire?wrap(t*(.5+.4*noise(i))+i*.31,1):
        wrap(age,1)*period-noise(i)*.21;
      if(u<0 || u>=1) continue;
      const k=fire?i:i+seed;
      const vx=fire?-28:-(38+143*noise(k));
      const vy=fire?-100:-45-129*noise(k+36);
      const g=fire?0:252;
      const px=x+vx*u+(fire?54*(noise(i)-.5)+7*sin(i+6*u):0);
      const py=y+vy*u+g*u*u;
      const alpha=fire?sin(PI*u):Math.max(0,1-u*u);
      if(!fire && py>y+59)continue;
      dot(c,px,py,3.2,'#ff630c',.19*alpha);
      dot(c,px,py,1.15,'#ffca50',alpha);
      if(!fire){
        c.strokeStyle='#ffec98'; c.lineWidth=1.1;
        c.beginPath(); c.moveTo(px,py);
        c.lineTo(px-vx*.042,py-(vy+2*g*u)*.042); c.stroke();
      }
    }
  }

  // Вариант декора выбирается только при входе на арену.
  function arrange(scene,seed=Date.now()%100000){
    const slots=scene.prop_slots.map(p=>({...p,variant:seed}));
    const mirror=noise(seed)>.5;
    for(const p of slots){
      if(mirror)p.x=1920-p.x;
    }
    slots.sort((a,b)=>a.x-b.x);
    for(let i=0;i<slots.length;i++){
      const p=slots[i],left=slots[i-1],right=slots[i+1];
      const min=left?left.x+left.width+p.width+6:p.width+6;
      const max=right?right.x-right.width-p.width-6:1914-p.width;
      const dx=(2*noise(seed+7+i)-1)*p.jitter;
      p.x=Math.round(Math.max(min,Math.min(max,p.x+dx)));
    }
    return slots;
  }

  /* Детали пола и привязанные к пропам эффекты рисуются в ЭКРАННЫХ
     координатах, а пол (panel ground, depth 1) движется с камерой —
     без -camera пятна/трещины/блики «переползают» относительно бойца.
     Поэтому все позиционные детали вычитают camera и зациклены с
     периодом тайла пола (960 мир. юнитов). */
  function details(c,id,t,shift,props,offset,camera=0){
    const tibet=id==='tibet', greece=id==='greek_temple';
    const seed=props[0]?.variant||0;
    c.save();
    c.translate(0,shift);
    // Ветер, блики моря и круги дождя.
    for(let k=0;k<30;k++){
      const phase=t*(1+noise(k))+k*11;
      if(tibet){
        const x=loopX(1010*noise(k)-t*73+9*sin(phase));
        dot(c,x,wrap(540*noise(k+34)+t*35+sin(phase)*5,540),1.2,'#effaff',.5);
      }else if(greece){
        /* Море живёт в panel far (depth .31) — блики скользят с его скоростью. */
        const x=wrap(381+noise(k)*209+offset/2-camera*.31,960);
        c.globalAlpha=.72*Math.max(0,sin(phase))**5;
        c.fillStyle='#fffee6';c.fillRect(x,351+noise(k+40)*23,3+noise(k+12)*7,1);
      }else{
        const u=wrap(phase,1);
        c.globalAlpha=.43*(1-u)**2;c.strokeStyle='#e2ecf6';
        c.beginPath();c.ellipse(wrap(noise(k)*960-camera,960),409+noise(k+53)*80,1+u*10,.3+u*1.6,0,0,PI*2);c.stroke();
      }
    }
    if(props.length) for(let j=0;j<9;j++){
      const x=wrap(noise(seed+13*j)*960+offset/2-camera,960),y=408+noise(seed+j+42)*70;
      if(tibet && j%2===0){
        c.globalAlpha=.85;c.fillStyle='#dbeaf2';
        for(let n=0;n<12;n++){
          c.beginPath();c.ellipse(x+noise(j+n)*44,y+noise(n)*2,7,1+noise(17+n)*3,0,0,2*PI);c.fill();
        }
      }else if(tibet||greece){
        c.strokeStyle=greece?'#8a765a':'#3e4c59';c.globalAlpha=.68;
        c.beginPath();c.moveTo(x,y);
        for(let n=1;n<9;n++)c.lineTo(x+n*4,y+n+noise(seed+n*j)*7);
        c.stroke();
      }else{
        c.globalAlpha=.37;c.fillStyle='#adc4ce';
        c.beginPath();c.ellipse(x,y,18+noise(j)*38,3,0,0,2*PI);c.fill();
        c.fillStyle='#dde5e4';c.fillRect(x-13,y-1,18,1);
      }
    }
    for(const p of props){
      /* Свечение привязано к пропу — тот стоит на полу (depth 1),
         значит и свечение движется с камерой. */
      const x=(offset ? wrap((p.x+offset)/2,960) : p.x/2)-camera,y=p.y/2;
      if(p.id==='torch'||p.id==='incense'){
        const h=y-p.height*.86;
        const glow=c.createRadialGradient(x,h,0,x,h,44);
        glow.addColorStop(0,'#ffb33ddd');glow.addColorStop(1,'#ff761000');
        c.globalAlpha=.75+.12*sin(14*t);c.fillStyle=glow;c.fillRect(x-44,h-44,88,88);
        for(let k=0;k<14;k++){
          const u=wrap(t*.42+k/14,1);
          dot(c,x-24*u+4*sin(8*u+t*2),h-72*u,2+u*6,'#ffe8cd',.22*(1-u));
        }
      }
    }
    c.restore();
  }

  function neva(c,t,shift,props,offset,camera=0){
    for(let i=0;i<96;i++){
      /* Блики на воде — вода живёт в panel mid (depth .68). */
      const x=wrap(960*noise(i+9)+offset/2-camera*.68+6*sin(1.7*t+i),960);
      const y=shift+251+106*noise(i+300)+1.2*sin(2*t+i);
      c.fillStyle='#ffde9e';
      c.globalAlpha=.35*(1+sin(t*3+i*53));
      c.fillRect(x,y,1+noise(i+8)*10,.7);
    }
    for(let i=0;i<5;i++){
      const x=loopX(29*t+offset/2+i*37+9*sin(i*7)), y=shift+86+32*sin(t*.4+i*3)+i*4;
      const flap=Math.sin(6*t+i)*3.1;
      c.globalAlpha=.85;c.strokeStyle='#352841';c.lineWidth=1.5;c.beginPath();
      c.moveTo(x-7,y-flap);c.quadraticCurveTo(x-3,y-3,x,y+1);
      c.quadraticCurveTo(x+3,y-3,x+7,y-flap);c.stroke();
    }
    for(const p of props)if(p.id==='lamp'){
      /* Свет фонаря привязан к пропу на полу — движется с камерой. */
      const x=(offset ? wrap((p.x+offset)/2,960) : p.x/2)-camera,y=shift+p.y/2-p.height*.83;
      const g=c.createRadialGradient(x,y,0,x,y,76);
      g.addColorStop(0,'#fff6b8');g.addColorStop(.24,'#ffb44587');g.addColorStop(1,'#ff702000');
      c.globalAlpha=.88+.05*sin(3*t);c.fillStyle=g;c.fillRect(x-76,y-76,152,152);
    }
  }
  function church(c,t,shift,props,offset,camera=0){
    for(const p of props){
      /* Дым/свечение привязаны к пропу на полу — движутся с камерой. */
      const x=(offset ? wrap(p.x+offset,1920) : p.x)/2-camera;
      const y=shift+p.y/2;
      if(p.prop==='props/censer.png'){
        for(let i=0;i<16;i++){
          const age=wrap(t*.28+i/16,1);
          const cx=x+3+age*(8*sin(t*.9+age*7)+7);
          const cy=y+p.height*.34-age*60;
          dot(c,cx,cy,1.3+age*4,'#e1d6c6',.08*sin(PI*age));
        }
      } else if(p.prop==='props/candles.png' || p.prop==='props/lamp.png'){
        const flameY=p.suspended?y+p.height*.31:y-p.height*.41;
        const glow=c.createRadialGradient(x,flameY,1,x,flameY,24);
        glow.addColorStop(0,'rgba(255,215,132,.35)');
        glow.addColorStop(1,'rgba(255,158,55,0)');
        c.globalAlpha=.72+.17*sin(7*t+p.x)+.1*cos(11*t+p.x);
        c.fillStyle=glow;
        c.fillRect(x-24,flameY-24,48,48);
      }
    }
  }
  function india(c,t,camera){
    // Wind moves debris in world coordinates, so it travels with the lane on a pan.
    const gust = 12*sin(t*1.7)+5*sin(t*3.1);
    for(let i=0;i<8;i++){
      const bag=i<2, speed=bag?58+i*15:90+i*7;
      const x=wrap(120+i*277+t*speed+gust-camera*.86,1620)-90;
      if(x < -18 || x > 978)continue;
      const phase=t*(bag?1.6:2.4)+i*4.3;
      const lift=(.5+.5*sin(phase))**2;
      const y=423+noise(i+9)*20-lift*(bag?72:22+26*noise(i+17));
      paper(c,x,y,phase*.85+.45*sin(phase),bag?.82:.35+.23*noise(i+13),bag);
    }
    // A few circling mynas cross the distant roofs.
    c.strokeStyle='#594d4b'; c.lineWidth=1.1; c.globalAlpha=.72;
    for(let i=0;i<5;i++){
      const x=wrap(70+i*21+t*17-camera*.28,1280)-40;
      const y=124+i%3*8+9*sin(t*.54+i*.6), wing=3*sin(t*7+i);
      c.beginPath();c.moveTo(x-5,y+wing);c.quadraticCurveTo(x-2,y-2,x,y);
      c.quadraticCurveTo(x+2,y-2,x+5,y+wing);c.stroke();
    }
    for(let i=0;i<17;i++){
      const x=wrap(i*87+t*(18+noise(i)*21)+gust*.5-camera*.84,1130)-55;
      const y=406+22*noise(i+31)-10*sin(t*.9+i);
      dot(c,x,y,.55+.6*noise(i+8),'#e1ba86',.16+.14*noise(i+51));
    }
  }
  function sakura(c,t,camera){
    // Petals curl and turn on their narrow edge as each gust passes.
    const gust=18*sin(t*.54)+6*sin(t*1.23);
    for(let i=0;i<78;i++){
      const depth=.24+.72*noise(i+90);
      const phase=t*(1.15+.65*depth)+i*2.7;
      const x=wrap(1470*noise(i+13)+(22+32*depth)*t+gust*depth+
        (6+7*depth)*sin(phase)-camera*depth,1470)-160;
      if(x<-10 || x>970)continue;
      const y=wrap(590*noise(i+101)+t*(15+18*depth)+7*cos(phase*.83),590)-26;
      const size=1.5+3.1*depth;
      c.save();
      c.translate(x,y);
      c.rotate(.52+.92*sin(phase*.77));
      c.scale(size*(.23+.77*abs(cos(phase))),size);
      c.globalAlpha=.52+.46*depth;
      c.fillStyle=i%3===0?'#e98bac':i%3===1?'#ffc9da':'#ffe6e6';
      c.strokeStyle='rgba(169,79,107,.56)';
      c.lineWidth=.2;
      c.beginPath();
      c.moveTo(-1.3,-.24);
      c.bezierCurveTo(-.36,-1.2,.7,-.85,1.12,-.38);
      c.lineTo(.79,-.08);
      c.lineTo(1.21,.06);
      c.bezierCurveTo(.69,.76,-.58,.74,-1.3,-.24);
      c.fill();
      c.stroke();
      c.restore();
    }
  }
  // Visible treads from the top landing to the bottom of the main staircase.
  const ritualTreads = [0,.020,.042,.065,.09,.116,.144,.174,.205,.239,.275,
    .316,.36,.407,.457,.511,.571,.639,.713,.794,.881,1];
  /* Перспектива: у подножия пирамиды тело в REST_ZOOM раза крупнее, чем на
     верховой площадке; падающее тело растёт от 1 до этого размера по мере
     скатывания, поэтому на земле оно не «прыгает» и не остаётся крошечным. */
  const REST_ZOOM = 1.5;

  function ritual(c, t, {x, landing, foot, upperHalfWidth, lowerHalfWidth, bowl},
    offset = 0, actors = {}, pass = 'all') {
    const cycle = 9;
    const strike = 3.64;
    const extract = 4.12;
    const deposit = 5.34;
    const release = 6.05;
    const descent = 2.45;
    const stainPasses = 24;
    const round = Math.floor(t / cycle);
    const age = t - round * cycle;
    const progress = Math.max(0, Math.min(1, (age-release)/descent));
    const landed = round + Number(progress >= 1);
    /* Сторона «как повезёт»: не строгое чередование, а шум — падение может
       чуть левее или чуть правее от раунда к раунду. */
    const side = i => noise(i*71+3) < .5 ? -1 : 1;
    const stepY = f => landing+(foot-landing)*f;
    const captive = actors.captive;
    const elite = actors.elite || actors.warrior;
    const priest = actors.priest;
    c.save();
    c.translate(x+offset,0);

    if (pass==='all' || pass==='back') {
      const coveredNow = progress ** 1.36;
      /* Крови с каждым трупом больше: масса пятен и прозрачность растут
         с номером цикла, а со второго цикла на каждой ступени появляется
         вторая брызга — лестница к концу матча липкая. */
      for(let stain=0; stain<Math.min(round+1,stainPasses); stain++){
        const covered = stain<round ? 1 : coveredNow;
        const mass = 1 + Math.min(stain,12)*.14;
        const alpha = .47 + Math.min(stain*.03,.28);
        const alpha2 = .59 + Math.min(stain*.03,.26);
        for(let i=0; i<ritualTreads.length-1;i++){
          const f = ritualTreads[i];
          if (f >= covered) break;
          const width = mix(upperHalfWidth,lowerHalfWidth,f);
          const radius = (4+noise(stain*13+i+30)*(13+29*f))*mass;
          const spread = stain ? 1.44+stain*.06 : .50;
          const dx = (noise(i+stain*113)-.5)*(width-radius)*spread;
          c.fillStyle = i%3
            ? 'rgba(107,24,17,'+alpha.toFixed(2)+')'
            : 'rgba(141,31,20,'+alpha2.toFixed(2)+')';
          c.beginPath();
          c.ellipse(dx,stepY(f)+2,radius,2.1+4*noise(stain+i*29),-.12,0,2*PI);
          c.fill();
          if (stain >= 1) {
            const dx2 = (noise(i+stain*57)-.5)*(width-radius*0.6)*1.7;
            c.fillStyle = i%3
              ? 'rgba(141,31,20,'+alpha2.toFixed(2)+')'
              : 'rgba(107,24,17,'+alpha.toFixed(2)+')';
            c.beginPath();
            c.ellipse(dx2,stepY(f)+3,radius*0.62,1.6+3*noise(i*7+stain),-.12,0,2*PI);
            c.fill();
          }
        }
      }
    }
    if(captive && (pass==='all' || pass==='base')){
      /* Порядок отрисовки: тела на полу — по глубине (y), а тела поверх
         кучи (level>0) — всегда перед ними, и чем выше уровень, тем
         ближе к зрителю: куча должна читаться стопкой, а не россыпью. */
      const drawKey = p => p.stack ? 4000+p.stack*10 : p.y;
      const poses=Array.from({length:landed},(_,i)=>ritualLanding(i,foot))
        .sort((a,b)=>drawKey(a)-drawKey(b));
      for(const pose of poses){
        c.fillStyle='rgba(77,25,20,.36)';
        c.beginPath();
        c.ellipse(pose.x,pose.y+6,REST_ZOOM*25,REST_ZOOM*5,0,0,2*PI);
        c.fill();
        ritualActor(c,captive,pose.x,pose.y,{...pose,zoom:REST_ZOOM});
      }
    }
    if(captive && age>=release && progress<1){
      // The final descent is painted against the floor instead of behind its lip.
      const fallingPass=progress<.85 ? 'back' : 'base';
      if(pass==='all' || pass===fallingPass){
        ritualTumble(c,captive,progress,round,landing,foot,side(round));
      }
    }

    const kneel = ease(2.74,3.18,age);
    const hoist = ease(deposit+.18,release,age);
    const escort = ritualEscort(age,release);
    if(pass==='all' || pass===escort.pass){
      const size = escort.size;
      const captiveX = escort.x - 39*size - 3*hoist;
      const captiveY = landing+escort.y-16*hoist;
      const eliteY = landing+escort.y-2*hoist;
      if(elite) ritualActor(c,elite,escort.x,eliteY,{
        zoom:size,
        stride: sin(age*15)*escort.walk,
        mirror:age>=6.49 && age<8.19,
        drop:.03*kneel*(1-escort.walk),
        hands:age<release
          ? [[(captiveX-escort.x-2)/(elite.rig.height*size),
              (captiveY-eliteY-41*size+kneel*9)/(elite.rig.height*size)],[-.11,-.50-.18*hoist]]
          : [[-.16-.19*(1-escort.walk),-.44-.22*(1-escort.walk)],[.18,-.46]]
      });
      if(captive && age<release) ritualActor(c,captive,captiveX,captiveY,{
        zoom:size, stride:sin(age*14)*escort.walk, drop:.22*kneel*(1-hoist),
        hands:[[-.12,-.45],[.15,-.48]],
        feet:age<2.74 ? [] : [[-.15,-.03],[.15,-.03]]
      });
    }

    if(pass==='all' || pass==='terrace'){
      const warrior=actors.warrior;
      if(warrior){
        ritualActor(c,warrior,-208,landing-3,{mirror:true,hands:[[-.11,-.41],[.13,-.46]]});
        ritualActor(c,warrior,208,landing-3,{hands:[[-.13,-.46],[.11,-.41]]});
      }
    }

    if(bowl && (pass==='all' || pass==='offerings')){
      const offerings = Math.min(6,round+Number(age>=deposit));
      for(let i=0;i<offerings;i++){
        drawRitualHeart(c,bowl.x+(i%3-1)*9,bowl.rim-Math.floor(i/3)*6,
          10+i%2,(noise(i+120)-.5)*.8);
      }
    }

    if(pass==='all' || pass==='front'){
      const lift=ease(2.65,3.28,age);
      const thrust=ease(strike-.18,strike,age);
      const liftHeart=ease(extract,4.64,age);
      const place=ease(4.64,deposit,age);
      const settle=ease(deposit,6.37,age);
      const priestX=-48+12*thrust-12*liftHeart-57*(place-settle);
      const carrying=age>=extract && age<deposit;
      let daggerX=.17+.13*lift+.04*thrust;
      let daggerY=-.44-.43*lift+.46*thrust;
      if(carrying){
        daggerX=mix(.37,.21,liftHeart)-.20*place;
        daggerY=mix(-.29,-.83,liftHeart)+.40*place;
      } else if(age>=deposit){
        daggerX=mix(0,.17,settle);
        daggerY=mix(-.43,-.44,settle);
      }
      if(priest) ritualActor(c,priest,priestX,landing+4,{
        hands:[[-.14,-.43],[daggerX,daggerY]],
        knife: carrying ? null : mix(-1.6*lift+2.25*thrust,-.36,settle),
        heart: carrying
      });
      if(age>=strike && age-strike<.32){
        const hit=(age-strike)/.32;
        for(let i=0;i<8;i++){
          const spread=8+25*noise(i+round);
          dot(c,(noise(i*19)-.5)*spread*hit+7,landing-30-hit*spread,
            1.1+noise(i+54)*1.6,'#a63b29',.68*(1-hit));
        }
      }
    }
    c.restore();
  }

  // Coordinates use feet as the depth anchor. The pass changes in the open
  // space beside the temple or at the gap between the two stretches of railing.
  const ritualApproach = [
    [0,76,-25,.63,'back'],
    [.86,209,-19,.72,'back'],
    [1.21,232,-17,.77,'terrace'],
    [1.60,206,-13,.82,'terrace'],
    [2.07,149,-8,.91,'terrace'],
    [2.39,104,4,.97,'front'],
    [2.82,51,6,1,'front']
  ];
  const ritualExit = [
    [6.05,51,6,1,'front'],
    [6.49,40,4,.98,'front'],
    [7.03,105,4,.95,'front'],
    [7.27,119,1,.93,'terrace'],
    [7.60,175,-11,.86,'terrace'],
    [7.85,208,-14,.80,'terrace'],
    [8.19,231,-19,.73,'back'],
    [9,76,-25,.63,'back']
  ];
  function ritualEscort(age,release){
    const path = age<release ? ritualApproach : ritualExit;
    const next = path.findIndex(point=>point[0]>age);
    if(next<0){
      const [,x,y,size,pass]=path[path.length-1];
      return {x,y,size,pass,walk:0};
    }
    const a=path[next-1], b=path[next];
    const f=(age-a[0])/(b[0]-a[0]);
    const blend=f*f*(3-2*f);
    return {x:mix(a[1],b[1],blend),y:mix(a[2],b[2],blend),
      size:mix(a[3],b[3],blend),pass:a[4],walk:sin(PI*f)};
  }

  // Angles relative to the floor, authored with the head on the right.
  // Elbows and knees read as bent, stretched or tucked even at arena scale.
  const ritualRestPoses = [
    {angle:1.55, arms:[[.10,.28],[2.65,.36]], legs:[[3.06,.12],[3.38,-.16]]},
    {angle:1.03, arms:[[1.02,-1.22],[-.27,1.14]], legs:[[3.59,-1.80],[2.76,-1.37]]},
    {angle:1.90, arms:[[.44,.68],[2.94,-.66]], legs:[[2.83,-1.42],[3.21,.17]]},
    {angle:1.28, arms:[[-.13,.14],[.38,-.32]], legs:[[3.47,.05],[2.62,.18]]},
    {angle:2.08, arms:[[2.56,1.48],[.94,-1.10]], legs:[[2.83,1.29],[3.53,-1.45]]},
    {angle:1.61, arms:[[.20,-.26],[1.73,1.17]], legs:[[2.97,.30],[3.33,-1.43]]}
  ];

  /* Кучка, а не ровный ряд: тела падают к центру пирамиды и кучкуются там
     в стопку (level = ярус в куче). Когда центральный кластер заполнен,
     излишки «скатываются» в боковые кластеры (±64, ±104, ±146 — по два
     тела), сторона выбирается шумом «как повезёт». Все позиции — чистая
     функция индекса: ritual() вызывается каждый кадр и каждый pass. */
  /* Куча, а не ровный ряд: тела падают к центру пирамиды и кучкуются там
     настоящей стопкой в ярусы 4/3/2 — центр держит девять тел и доминирует.
     Излишки скатываются ОДИНОЧНЫМИ телами по бокам (±110..±260), и только
     когда и они заполнены, растит башню на крайнем кластере своей стороны.
     Все позиции — чистая функция индекса: ritual() вызывается каждый кадр
     и каждый pass. */
  const HEAP_CENTER_CAP = [4,3,2];
  const HEAP_STACK_Y = 16;
  const HEAP_SIDE_X = [-110,-160,-210,-260,110,160,210,260];
  function ritualHeapSlot(index){
    const occ = [0,0,0,0,0,0,0,0,0,0,0];
    for(let i=0;i<=index;i++){
      const luck = noise(i*71+3) < .5 ? -1 : 1;   // та же «удаля» что и side()
      let z;
      if(occ[0] < HEAP_CENTER_CAP[0]) z = 0;
      else if(occ[1] < HEAP_CENTER_CAP[1]) z = 1;
      else if(occ[2] < HEAP_CENTER_CAP[2]) z = 2;
      else {
        const own = luck < 0 ? [3,4,5,6] : [7,8,9,10];
        const other = luck < 0 ? [7,8,9,10] : [3,4,5,6];
        z = own.find(k=>occ[k] === 0);
        if(z === undefined) z = other.find(k=>occ[k] === 0);
        /* Матч до трёх раундов даёт до ~33 тел: всё, что не влезло,
           растит башню на крайнем кластере своей стороны. */
        if(z === undefined) z = luck < 0 ? 6 : 10;
      }
      occ[z]++;
      if(i === index) return { zone: z, level: occ[z]-1, luck: luck };
    }
    return { zone: 0, level: 0, luck: 1 };
  }

  function ritualLanding(index,foot){
    const slot = ritualHeapSlot(index);
    const direction = slot.luck;
    const shape = ritualRestPoses[index%ritualRestPoses.length];
    const variation=(type,i,j)=>(noise(index*29+type*17+i*7+j*3)-.5)*.24;
    const rotation=direction*(shape.angle+variation(3,0,0));
    function bodyAngles(limbs,type){
      return limbs.map(([proximal,distal],i)=>{
        const worldAngle=direction===1 ? proximal : PI-proximal;
        return [worldAngle-rotation+variation(type,i,0),direction*distal+variation(type,i,1)];
      });
    }
    const jitter=(noise(index*31+7)-.5);
    let x, y, stack;
    if (slot.zone < 3) {
      /* Центральная куча: ярусы 4/3/2, колонны внутри яруса сомкнуты —
         читается стопкой тел, а не россыпью. */
      const cap = HEAP_CENTER_CAP[slot.zone];
      const col = slot.level % cap;
      x = (col - (cap-1)/2)*(30+slot.zone*4) + jitter*22;
      y = foot+11 - slot.zone*HEAP_STACK_Y + (noise(index+75)-.5)*8;
      stack = slot.zone;
    } else {
      /* Боковые излишки: одиночные тела; перебор растит башню на краю. */
      x = HEAP_SIDE_X[slot.zone-3] + jitter*44;
      y = foot+11 - Math.min(slot.level,6)*HEAP_STACK_Y
        + (noise(index+75)-.5)*10;
      stack = slot.level;
    }
    return {
      x: x,
      y: y,
      level: slot.level,
      stack: stack,
      rotation,
      joints:{arms:bodyAngles(shape.arms,0),legs:bodyAngles(shape.legs,1)}
    };
  }

  function ritualTumble(c,captive,time,round,landing,foot,direction){
    const distance=time**1.36;
    const index=Math.max(0,ritualTreads.findIndex(f=>f>distance)-1);
    const start=ritualTreads[index], end=ritualTreads[index+1];
    const phase=(distance-start)/(end-start);
    const kick=sin(PI*Math.min(1,phase*1.65))*Math.exp(-phase*1.4);
    const variation=2*noise(round*37+index)-1;
    const bounce=sin(PI*phase)*(5+(end-start)*(foot-landing)*.52);
    const roll=time*PI*5.2;
    const lag=1.1+round%5*.53;
    const arms=[
      [2.83+.80*sin(roll+lag)+.75*kick*variation,-1.06+1.12*cos(roll*1.31)-.92*kick],
      [.41+.90*sin(roll+2+lag)-.83*kick,1.14+.92*sin(roll*1.63+.9)+.60*kick*variation]
    ];
    const legs=[
      [1.80+.67*sin(roll+1.6)+.62*kick,.76+1.10*sin(roll*1.41+lag)+1.08*kick],
      [1.43+.64*sin(roll-.5)-.65*kick,-.84+.99*cos(roll*1.48+lag)-1.12*kick*variation]
    ];
    // Ease out of the last impact into the same pose that remains on the
    // floor. Unwrap the angle so the body never snaps backwards on contact.
    const rest=ritualLanding(round,foot);
    const settle=ease(.85,1,time);
    const rotation=direction*(1.18+roll+.47*kick*variation);
    const restAngle=rest.rotation + 2*PI*Math.round((direction*(1.18+.85*PI*5.2)-rest.rotation)/(2*PI));
    const blend=(limbs,restLimbs)=>limbs.map(([a,b],i)=>[
      a+wrap(restLimbs[i][0]-a+PI,2*PI)*settle-PI*settle,
      mix(b,restLimbs[i][1],settle)
    ]);
    /* Излишки, которым куча по центру не места, в полёте описывают дугу
       от вершины кучи вбок — «скатываются с верху», а не съезжают рядом. */
    const arc = Math.abs(rest.x) > 30
      ? Math.sign(rest.x)*24*Math.sin(PI*Math.min(1,distance*1.15)) : 0;
    const x=mix(direction*(6+31*distance)+12*sin(time*PI*3)+arc,rest.x,ease(.68,1,time));
    const y=mix(mix(landing-8,foot,distance)-bounce,rest.y,settle);
    ritualActor(c,captive,x,y,{
      rotation:mix(rotation,restAngle,settle),
      joints:{arms:blend(arms,rest.joints.arms),legs:blend(legs,rest.joints.legs)},
      /* Размер следует за положением на лестнице: с вершины (1) тело
         дорастает до REST_ZOOM у подножия — иначе оно долетает крошечным. */
      zoom:mix(1,REST_ZOOM,distance)
    });
  }

  const mix = (from,to,f)=>from+(to-from)*f;
  function ease(start,end,t) {
    const f=Math.max(0,Math.min(1,(t-start)/(end-start)));
    return f*f*(3-2*f);
  }

  function drawRitualHeart(c,x,y,size,angle){
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.scale(size,size);
    c.fillStyle='#651918';
    c.beginPath();
    c.moveTo(-.12,.54); c.bezierCurveTo(-.46,.27,-.67,-.27,-.29,-.42);
    c.bezierCurveTo(-.17,-.63,.18,-.27,.30,-.32);
    c.bezierCurveTo(.59,-.14,.47,.18,-.12,.54);
    c.fill();
    c.fillStyle='#d05437';
    c.beginPath();
    c.ellipse(-.23,-.12,.21,.24,-.35,0,2*PI);
    c.fill();
    c.fillStyle='#ed8a60';
    c.fillRect(-.14,-.53,.14,.23);
    c.restore();
  }

  function ritualActor(c, {image, rig}, x, y, {
    hands = [], feet = [], stride = 0, drop = 0, mirror = false, rotation = 0, zoom = 1, joints = null, knife = null, heart = false
  } = {}) {
    if (!image) return;
    const {parts, origin, height, size} = rig;
    const dropPixels = drop * size;
    c.save();
    c.translate(x,y);
    c.rotate(rotation);
    if (rotation) c.translate(0, height * zoom * .44);
    c.scale((mirror ? -1 : 1) * height * zoom / size, height * zoom / size);
    c.translate(-origin[0], -origin[1]);

    function draw(part, x, y, angle) {
      const [sx,sy,w,h] = part.rect;
      c.save();
      c.translate(x,y);
      if (angle) c.rotate(angle);
      c.drawImage(image, sx,sy,w,h, -part.anchor[0],-part.anchor[1],w,h);
      c.restore();
    }

    function limb(upper, lower, endpoint, bend, angles) {
      const [sx,sy]=upper.joint, [mx,my]=lower.joint, [ex,ey]=lower.tip;
      const startY=sy+dropPixels;
      const a=Math.hypot(mx-sx,my-sy), b=Math.hypot(ex-mx,ey-my);
      let upperAngle,lowerAngle;
      if(angles){
        upperAngle=angles[0];
        lowerAngle=upperAngle+angles[1];
      } else {
        const dx=endpoint[0]-sx, dy=endpoint[1]-startY;
        const distance=Math.min(a+b-.1,Math.max(Math.abs(a-b)+.1,Math.hypot(dx,dy)));
        const aim=Math.atan2(dy,dx);
        upperAngle=aim+bend*Math.acos((a*a+distance*distance-b*b)/(2*a*distance));
        lowerAngle=Math.atan2(distance*sin(aim)-a*sin(upperAngle),distance*cos(aim)-a*cos(upperAngle));
      }
      const elbowX=sx+a*cos(upperAngle), elbowY=startY+a*sin(upperAngle);
      draw(upper,sx,startY,upperAngle-Math.atan2(my-sy,mx-sx));
      draw(lower,elbowX,elbowY,lowerAngle-Math.atan2(ey-my,ex-mx));
      return [elbowX+b*cos(lowerAngle),elbowY+b*sin(lowerAngle)];
    }

    for (let i=0; i<2; i++) {
      const [upper,lower] = parts.legs[i];
      const step = stride * (i ? 1 : -1);
      const [fx,fy] = feet[i]
        ? [origin[0]+feet[i][0]*size, origin[1]+feet[i][1]*size]
        : [lower.tip[0]+step*.12*size, lower.tip[1]-Math.max(0,step)*.055*size];
      limb(upper,lower,[fx,fy], i ? -1 : 1,joints?.legs[i]);
    }
    const torso = parts.torso;
    draw(torso,torso.joint[0],torso.joint[1]+dropPixels,0);
    for (let i=0; i<2; i++) {
      const [upper,lower] = parts.arms[i];
      const [hx,hy] = hands[i]
        ? [origin[0]+hands[i][0]*size, origin[1]+hands[i][1]*size]
        : [upper.joint[0]+(i ? 1 : -1)*size*.04, lower.tip[1]+dropPixels+size*.045];
      const [handX,handY] = limb(upper,lower,[hx,hy],i ? -1 : 1,joints?.arms[i]);
      if(i===1 && knife!==null) ritualKnife(c,handX,handY,knife,size*.24);
      if(i===1 && heart) drawRitualHeart(c,handX+size*.043,handY,size*.174,-.31);
    }
    c.restore();
  }

  function ritualKnife(c,x,y,angle,length) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.scale(length,length);
    c.fillStyle='#976947';
    c.fillRect(-.14,-.095,.34,.19);
    c.fillStyle='#18252c';
    c.beginPath();
    c.moveTo(.12,-.15); c.lineTo(.55,-.16); c.lineTo(.77,-.085);
    c.lineTo(1,0); c.lineTo(.69,.12); c.lineTo(.34,.13); c.lineTo(.12,.07);
    c.closePath();
    c.fill();
    c.fillStyle='#8ba3a5';
    c.beginPath();
    c.moveTo(.18,-.135); c.lineTo(.57,-.14); c.lineTo(.99,0); c.lineTo(.56,-.075);
    c.closePath();
    c.fill();
    c.restore();
  }

  function draw(c,id,t,shift,props,offset=0,camera=0){
    c.save();
    if(['tibet','greek_temple','soviet_blocks'].includes(id))details(c,id,t,shift,props,offset,camera);
    if(id==='japan_osaka') sakura(c,t,camera-offset/2);
    if(id==='india_slums') india(c,t,camera-offset/2);
    if(id==='orthodox_church') church(c,t,shift,props,offset,camera);
    if(id==='petersburg') neva(c,t,shift,props,offset,camera);
    if(id==='rooftop_rain') roof(c,t,shift,camera);
    if(id==='industrial_dusk') forge(c,t);
    for(const p of props){
      if(p.flame){
        torch(c,t,p,shift);
        continue;
      }
      const fire=p.prop==='props/brazier.png';
      if(!fire && p.prop!=='props/machine.png' && p.prop!=='props/pipe.png')continue;
      if(!fire && id!=='industrial_dusk')continue;
      const s=p.scale||1;
      /* Огни привязаны к пропам на полу — движутся с камерой. */
      const x=(p.x+offset+s*((fire?180:p.prop==='props/machine.png'?234:120)-p.anchor[0]))/2-camera;
      const y=shift+(p.y+s*((fire?198:p.prop==='props/machine.png'?307:250)-p.anchor[1]))/2;
      const pipe=p.prop==='props/pipe.png';
      source(c,pipe?t+2:t,(offset ? wrap(x,960) : x),y,fire,pipe?5.7:3.9);
    }
    c.restore();
  }
  return {draw,drawLayer,arrange,ritual};
})();
