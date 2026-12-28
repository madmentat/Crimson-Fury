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

  function temple(c,t,shift){
    for(let i=0;i<82;i++){
      const z=noise(i), p=t*(1+z)+i;
      const x=loopX(1020*noise(i+91)+20*sin(p)+12*sin(.7*t)-t*(14+z*28));
      const y=wrap(550*noise(i+177)+t*(28+59*z)+5*cos(p),550)-5;
      dot(c,x,y,.55+1.55*z,'#f2fbff',.33+.46*z);
    }
    for(let i=0;i<9;i++){
      const p=1.9*t+i*5, z=noise(i+4);
      const x=loopX(1010*noise(i)-t*(67+42*z)+31*sin(.82*t)+12*cos(p));
      const floor=416+shift+z*52;
      const y=i<4?floor-abs(sin(p*.67))*(9+28*z):
        wrap(481*noise(i+9)+t*(29+18*z),floor+30)-20+12*sin(p);
      c.save(); c.translate(x,y); c.rotate(.8*p+.8*sin(p));
      c.scale(.75+z*.55,.2+.8*abs(cos(p*1.3)));
      c.globalAlpha=.9; c.fillStyle=i%2?'#b84c29':'#de8937';
      c.beginPath(); c.moveTo(-7,0); c.quadraticCurveTo(-1,-7,7,-1);
      c.quadraticCurveTo(2,5,-7,0); c.fill();
      c.strokeStyle='#713724'; c.lineWidth=.8;
      c.beginPath(); c.moveTo(-9,1); c.lineTo(5,-1); c.stroke(); c.restore();
    }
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
  function draw(c,id,t,shift,props,offset=0,camera=0){
    c.save();
    if(['tibet','greek_temple','soviet_blocks'].includes(id))details(c,id,t,shift,props,offset,camera);
    if(id==='japan_osaka') sakura(c,t,camera-offset/2);
    if(id==='india_slums') india(c,t,camera-offset/2);
    if(id==='orthodox_church') church(c,t,shift,props,offset,camera);
    if(id==='petersburg') neva(c,t,shift,props,offset,camera);
    if(id==='temple_snow') temple(c,t,shift);
    if(id==='rooftop_rain') roof(c,t,shift,camera);
    if(id==='industrial_dusk') forge(c,t);
    for(const p of props){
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
  return {draw,arrange};
})();
