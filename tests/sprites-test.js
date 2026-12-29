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
 save(){stack.push(sign)},restore(){sign=stack.pop()},scale(x){sign*=x},
 translate(){},beginPath(){},ellipse(){},fill(){},
 drawImage(img,x,y,w){record={key:img.key,center:(x+w/2)*sign,sign}}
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
    assert.equal(record.sign,direction);assert.equal(record.key,frame.image);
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
