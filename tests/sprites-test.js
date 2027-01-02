'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const context=vm.createContext({window:{addEventListener(){}}});
for(const file of ['js/core.js','js/characters.js','assets/fighters/offline.js','js/sprites.js','js/renderer.js']){
 vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context);
}
const MK=vm.runInContext('MK',context);
const S=MK.Sprites;
let sign=1,stack=[],record;
const ctx={
 save(){stack.push(sign)},restore(){sign=stack.pop()},scale(x){sign*=Math.sign(x)},
 translate(){},rotate(){},beginPath(){},ellipse(){},fill(){},moveTo(){},lineTo(){},closePath(){},stroke(){},
 drawImage(img,x,y,w,h){record={key:img.key,center:(x+w/2)*sign,sign,y,w,h};}
};
MK.Renderer.init({getContext:()=>ctx});
for(const char of MK.CHARACTERS){
 const data=MK.localSprites.characters[MK.localSprites.bindings[char.id]];
 const images={};
 for(const key in data.images)images[key]={key,width:384,height:320};
 S.packs.set(char.id,{data,images});
 const f={char,x:100,y:448,state:'attack'};
 for(const [key,a] of Object.entries(char.attacks)){
 f.currentAttack=a;
  for(let t=0;t<a.startup+a.active+a.recovery;t++){
   f.attackFrame=t;
   const frame=S.select(f,data,t);
   const clip=data.animations[data.attacks[key]];
   const phased=clip && clip.frames.some(k=>k.phase);
   if(phased) assert.equal(frame.phase==='active',t>=a.startup&&t<a.startup+a.active,key);
   let first;
   for(const direction of [1,-1]){
    f.facing=direction;record=null;
    MK.Renderer.drawFighter(f,{},t);
    assert.equal(record.sign,direction*(frame.flip?-1:1));assert.equal(record.key,frame.image);
    if(direction===1)first=record.center;else assert.equal(record.center,-first);
    assert.equal(stack.length,0);
   }
  }
 }
 f.state='jump';
 assert(new Set([-12,-8,0,9,11].map(v=>{f.vy=v;return S.select(f,data,0).image})).size>=3);
 console.log(char.id,'OK');
}
for(const data of Object.values(MK.localSprites.characters)){
 const clips=data.animations;
 const legacy=(data.id==='ninja'||data.id==='samurai');
 if(legacy){
  for(const [name,total] of Object.entries({walk:20,back:24,run:12,rise:20,jump:40,landing:5})){
   const frames=clips[name].frames;
   assert.equal(frames.reduce((sum,k)=>sum+k.ticks,0),total,name);
   if(clips[name].loop) assert.equal(new Set(frames.map(k=>k.image)).size,8,name);
  }
 }else{
  for(const name of ['walk','back','run','rise','jump','landing','idle']){
   const clip=clips[name];
   assert(clip&&clip.frames.length,name);
   assert(clip.frames.reduce((sum,k)=>sum+k.ticks,0)>0,name);
   if(clip.loop && name!=='idle') assert(new Set(clip.frames.map(k=>k.image)).size>=2,name+' loop frames');
  }
 }
 for(const [name,{frames,loop}] of Object.entries(clips)){
  const total=frames.reduce((sum,k)=>sum+k.ticks,0);
  for(let t=0;t<total;t+=.25){
   const pose=S.sample(frames,t,loop);
   assert.equal(pose.image,S.frameAt(frames,t,loop).image,name);
   for(const p of [pose,pose.partner].filter(Boolean)){
    assert(data.images[p.image],name+' '+p.image);
    assert(Number.isFinite(p.x??0)&&Number.isFinite(p.y??0),name);
   }
  }
 }
 const fighter={state:'jump',y:360};
 const jumpImages=[-11,-7,0,8,11].map(v=>{fighter.vy=v;return S.select(fighter,data,0).image});
 if(legacy) assert.deepEqual(jumpImages,['load_jump','ascend','jump','descend','land']);
 else {
  assert(jumpImages.every(n=>data.images[n]),'jump images exist');
  assert(new Set(jumpImages).size>=3,'jump has several poses');
 }
 fighter.state='getup';fighter.y=MK.GROUND;
 assert.equal(S.select(fighter,data,0).image,'down_flat');
 const getupTotal=data.animations.getup.frames.reduce((sum,k)=>sum+k.ticks,0);
 assert.equal(S.select(fighter,data,getupTotal-1).image,'idle');
 fighter.stateTimer=MK.GETUP_TICKS;
 assert.equal(S.select(fighter,data,0).image,'down_flat','first recovery pose');
 fighter.stateTimer=1;
 assert.equal(S.select(fighter,data,MK.GETUP_TICKS-1).image,'idle','getup ends before controls resume');
 const landing=data.animations.landing.frames;
 const down={state:'idle',y:MK.GROUND,landLag:MK.LAND_LAG};
 assert.equal(S.select(down,data,0).image,landing[0].image,'contact pose on the first landing tick');
 down.landLag=1;
 assert.equal(S.select(down,data,MK.LAND_LAG-1).image,landing.at(-1).image,'landing reaches its last pose');
 const gait={state:'walk',facing:1,y:MK.GROUND};
 for (let t=0;t<9;t++) S.select(gait,data,t);
 gait.state='idle';
 S.select(gait,data,9);
 gait.state='run';
 const walkTotal=data.animations.walk.frames.reduce((sum,key)=>sum+key.ticks,0);
 const runTotal=data.animations.run.frames.reduce((sum,key)=>sum+key.ticks,0);
 assert.equal(S.select(gait,data,10).image,S.frameAt(data.animations.run.frames,9*runTotal/walkTotal).image,
              'double tap carries walk phase into run');
 const thrower={state:'throw',throwKind:'toss',throwDuration:50,stateTimer:22};
 assert.equal(S.select(thrower,data,28).image,S.selectPaired(thrower,{state:'thrown'},data,28).frame.image);
 /* Finish Him: позы проигравшего и анимация фаталити победителя. */
 for(const [pose,clip] of [['stand','dizzy'],['kneel','kneel'],['lie','lie'],['beheaded','beheaded_body']]){
  const down={isDead:true};
  assert.equal(S.select(down,data,0).image,data.animations.finisher.frames[0].image,'finisher fallback');
  down.finishPose=pose;
  assert.equal(S.select(down,data,0).image,data.animations[clip].frames[0].image,'finish pose '+pose);
 }
 assert.equal(S.select({state:'fatality'},data,0).image,data.animations.finish.frames[0].image,'fatality clip');
 console.log(data.id,'animation timing OK');
}

// Subtick rendering moves the drawing while the contact image and phase stay on the simulation tick.
{
 const frames=[{image:'load',ticks:4,x:0,phase:'startup'},{image:'hit',ticks:4,x:16,phase:'active'}];
 const pose=S.sample(frames,4,false,0,-0.5);
 assert.equal(pose.image,'hit');
 assert.equal(pose.phase,'active');
 assert(pose.x<S.sample(frames,4).x);
}

// Short physical recovery still reaches the final guard drawing.
{
 const clip={frames:[{image:'load',ticks:3,phase:'startup'},
   {image:'hit',ticks:4,phase:'active'},{image:'return',ticks:17,phase:'recovery'},
   {image:'guard',ticks:1,phase:'recovery'}]};
 const timing={startup:4,active:3,recovery:4};
 assert.equal(S.attackFrame(clip,timing,4).image,'hit');
 assert.equal(S.attackFrame(clip,timing,7).image,'return');
 assert.equal(S.attackFrame(clip,timing,10).image,'guard');
}

for (const char of MK.CHARACTERS) {
 const data=MK.localSprites.characters[MK.localSprites.bindings[char.id]];
 for (const [id,name] of [['LP','air_straight'],['HP','air_hammer'],['H','air_high'],['L','air_double']]) {
  const a=char.attacks[id];
  const clip=data.animations[data.airAttacks?.[id] || name];
  const pose=S.select({char,state:'attack',currentAttack:a,y:MK.GROUND-75,attackFrame:a.startup},data,0);
  assert.equal(pose.image,clip.frames.find(f=>f.phase==='active').image,char.id+' '+id+' air contact');
  assert((pose.y||0)>=-12,char.id+' '+id+' follows the physics arc');
 }
}

// Суперприёмы в просмотрщике и бою должны совпадать на каждом такте.
for(const char of MK.CHARACTERS){
 const data=MK.localSprites.characters[MK.localSprites.bindings[char.id]];
 for(const [key,{atk,duration}] of Object.entries(char.supS)){
  const frames=data.animations[data.supers[key]].frames;
  assert.equal(frames.reduce((sum,p)=>sum+p.ticks,0),duration,key);
  const fighter={char,state:'super',currentAttack:atk,y:MK.GROUND};
  for(let t=0;t<duration;t++){
   fighter.stateTimer=duration-t;
   fighter.attackFrame=t;
   const pose=S.select(fighter,data,t);
   assert.equal(pose.image,S.frameAt(frames,t).image,key+' '+t);
   if(frames.some(p=>p.phase))
    assert.equal(pose.phase==='active',t>=atk.startup&&t<atk.startup+atk.active,key+' '+t);
  }
  console.log(key,duration,'OK');
 }
}

for(const data of Object.values(MK.localSprites.characters)){
 const victim={isDead:true,finishPose:'beheaded'};
 const folded=data.animations.beheaded_body.frames[data.animations.beheaded_body.frames.length-1];
 for(const [collapseTick,image] of [[0,'cut_stand'],[8,'cut_knees'],[18,'cut_tip'],[23,'cut_lean'],[27,'cut_fall'],[30,'cut_folded'],[180,'cut_folded']]){
  victim.collapseTick=collapseTick;
  const frame=S.select(victim,data,collapseTick);
  assert.equal(frame.image,image);
  assert(frame.neck.every(Number.isFinite));
  if(collapseTick>=30)assert.deepEqual(Array.from(frame.anchor),Array.from(folded.anchor));
 }
 const falling={state:'knockdown',hitBy:{sweep:true}};
 if(data.id==='ninja'||data.id==='samurai'){
  for(const [tick,image] of [[0,'trip_fall'],[4,'trip_air'],[10,'trip_up'],[18,'down_flat']])
   assert.equal(S.select(falling,data,tick).image,image);
 }else{
  const fallImages=[0,5,9,18,25].map(t=>S.select(falling,data,t).image);
  assert(fallImages.every(n=>data.images[n]),'fall images exist');
  assert(new Set(fallImages).size>=3,'fall animation has distinct poses');
 }
}

/* Парные броски должны рисоваться при любом сочетании бойцов: все
   partner-образы из throw-клипа бросающего обязаны существовать в паке
   жертвы (иначе selectPaired молча теряет схваченного). */
for(const thrower of Object.values(MK.localSprites.characters)){
 for(const name of ['throw_trip','throw_shoulder']) assert(thrower.animations[name]?.paired,name);
 for(const move of Object.values(MK.THROW_MOVES)){
  const kind=move.clip, clip=thrower.animations[kind];
  if(!clip)continue;
  assert(clip.paired,kind+' paired');
  if(kind==='throw_chest'||kind==='throw_slam'){
   assert.equal(clip.frames.reduce((t,f)=>t+f.ticks,0),move.total);
  }
  for(const frame of clip.frames){
   if(!frame.partner)continue;
   for(const victim of Object.values(MK.localSprites.characters)){
    assert(victim.images[frame.partner.image],kind+' '+frame.partner.image+' missing in '+victim.id);
   }
  }
 }
}
console.log('CROSS-THROW COMPAT OK');

{
 const char=MK.CHAR_BY_ID.monk;
 const {data}=S.packs.get(char.id);
 const scale=char.bodyH/data.height;
 const monk={char,state:'attack',currentAttack:char.attacks.crouchPunch,attackFrame:5,y:MK.GROUND};
 assert(S.draw(ctx,monk,5));
 assert.equal(record.key,'crouch_jab');
 assert.equal(record.w,384*scale);
 assert(Math.abs(record.y+312*record.h/320)<1e-8,'crouch punch keeps the feet planted');
 const crouchStrike=S.select(monk,data,0);
 const crouchGuard=S.select({...monk,state:'crouch'},data,0);
 assert.equal(crouchStrike.image,'crouch_jab');
 assert.equal(crouchGuard.image,'load');
 assert.equal(S.select({...monk,attackFrame:16},data,0).image,crouchGuard.image);
 for(const [lastLead,image] of [[true,'jab'],[false,'jab_rear']]){
  const pose=S.select({...monk,currentAttack:char.attacks.LP,attackFrame:4,lastLead},data,0);
  assert.equal(pose.image,image,'standing body punch uses the drawn body-level pose');
 }

 const yumi={char:MK.CHAR_BY_ID.yumi,state:'throw',throwDuration:32,stateTimer:19,throwMotion:{style:'chest'}};
 monk.state='thrown';
 assert(S.drawPaired(ctx,yumi,monk,13));
 assert.equal(record.key,'trip_push');
 const contact=S.selectPaired(yumi,monk,S.packs.get('yumi').data,13).frame;
 assert.equal(contact.partner.image,'guard_hit','chest contact happens before the fall');

 const robot={char:MK.CHAR_BY_ID.robot,state:'throw',throwDuration:43,stateTimer:27,throwMotion:{style:'slam'}};
 const paired=S.selectPaired(robot,monk,S.packs.get('robot').data,16).frame;
 assert.equal(paired.partner.image,'carried');
 // Capture the victim even when the thrower's sprite paints in front of it.
 const calls=[];
 const recording={...ctx,drawImage(img,x,y,w){calls.push([img.key,w]);}};
 assert(S.drawPaired(recording,robot,monk,16));
 assert.deepEqual(calls.find(([name])=>name==='carried'),['carried',384*(scale*data.imageLayout.carried.scale)]);
}
