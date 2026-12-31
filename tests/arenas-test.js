'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file));
const MK={},context=vm.createContext({MK,Image:class {
 set src(file){
   const b=read(file);
   this.path=file;
   this.naturalWidth=b.readUInt32BE(16);this.naturalHeight=b.readUInt32BE(20);
   this.complete=true;
 }
}});
for(const file of ['scenes/catalog.js','js/ambience.js','js/stages.js'])
 vm.runInContext(read(file).toString(),context,{filename:file});
const arrange=vm.runInContext('StageAmbience.arrange',context);
let depth=0;
const ctx=new Proxy({
 save(){depth++},restore(){depth--},
 createRadialGradient(){return {addColorStop(){}}},
 ellipse(...args){assert(args.length>=7 && args.every(Number.isFinite))}
},{get:(obj,key)=>obj[key]??((...args)=>assert(!args.some(v=>typeof v==='number'&&!Number.isFinite(v))))});
assert(!MK.Stages.byId('temple_snow'),'замёрзший храм снят с ротации');
assert.equal(MK.Stages.list()[0].scene_id,'nordic_fjord','Гавань ярла занимает место прежней арены');
for(const id of ['nordic_fjord','tibet','greek_temple','soviet_blocks','petersburg','orthodox_church','india_slums','japan_osaka','egypt_oasis','aztec_city']){
 const s=MK.Stages.byId(id);
 assert.deepStrictEqual(JSON.parse(JSON.stringify(s)),JSON.parse(read('scenes/'+id+'/'+id+'.json')));
 /* Понятие «статичный объект»: всё, что стоит на полу арены (prop_slots и
    side_props), привязано к полу — depth 1, движется вместе с panel ground.
    Параллакс (depth<1) — роль панелей панорамы, не пропов. */
 for(const s2 of MK.Stages.list()){
  const props=(s2.prop_slots||[]).concat((s2.panorama&&s2.panorama.side_props)||[]);
  for(const p of props)
   assert.equal(p.depth,1,s2.scene_id+' '+(p.id||p.prop));
 }
 for(const file of Object.values(s.layers).flat()){
  const b=read('scenes/'+id+'/'+file);
  assert.deepStrictEqual([b.readUInt32BE(16),b.readUInt32BE(20)],file.startsWith('props/')?[360,400]:[1920,1080]);
 }
 if(id==='nordic_fjord'){
  const ship=s.panorama.panels.find(panel=>panel.layer==='ship');
  const aurora=s.panorama.panels.find(panel=>panel.layer==='aurora');
  assert(ship.bob>0 && ship.depth<1);
  assert(aurora.depth<ship.depth && aurora.bobRate<1);
  let origin,shipY;
  const motionCtx=new Proxy(ctx,{get:(obj,key)=>{
   if(key==='translate') return (x,y)=>{origin=[x,y];};
   if(key==='drawImage') return image=>{if(image.path?.endsWith('/ship.png')) shipY=origin?.[1];};
   return obj[key];
  }});
  MK.Stages.set(id);
  for(const t of [0,1.3]){
   assert(MK.Stages.draw(motionCtx,t,0));
   if(t===0) assert.equal(shipY,0,'начальное положение ладьи');
   else assert(shipY>0,'ладья качается по времени сцены');
  }
 }
 if(s.ritual?.actors){
  const ritual=vm.runInContext('StageAmbience.ritual',context);
  const actors={};
  for(const [name,rig] of Object.entries(s.ritual.actors)){
   const img=read('scenes/'+id+'/'+rig.asset);
   const w=img.readUInt32BE(16),h=img.readUInt32BE(20);
   for(const part of [rig.parts.torso,...rig.parts.arms.flat(),...rig.parts.legs.flat()]){
    const [x,y,width,height]=part.rect;
    assert(x>=0&&y>=0&&width>0&&height>0&&x+width<=w&&y+height<=h,rig.asset);
   }
   actors[name]={rig,image:{id:name}};
  }
  const captiveCountAt=(time,pass='all')=>{
   let parts=0;
   ritual(new Proxy(ctx,{get:(obj,key)=>key==='drawImage'
    ? img=>{if(img===actors.captive.image)parts++}
    : obj[key]}),time,s.ritual,0,actors,pass);
   assert.equal(depth,0);
   return parts/9;
  };
  assert.equal(captiveCountAt(0),1);
  if(s.ritual.frontLayer){
   assert.equal(captiveCountAt(0,'front'),0);
   assert.equal(captiveCountAt(0,'back'),1);
   assert.equal(captiveCountAt(2.46,'front'),1);
  }
  if(s.ritual.bowl){
   const offeringsAt=(time,pass='offerings')=>{
    let hearts=0,paint;
    const context=new Proxy(ctx,{
     get:(obj,key)=>key==='fill' ? ()=>{if(paint==='#651918')hearts++} : obj[key],
     set:(_obj,key,value)=>{if(key==='fillStyle')paint=value;return true}
    });
    ritual(context,time,s.ritual,0,actors,pass);
    return hearts;
   };
   assert.equal(offeringsAt(0),0);
   assert.equal(offeringsAt(4.62),0);
   assert.equal(offeringsAt(4.62,'front'),1);
   assert.equal(offeringsAt(5.4),1);
   assert.equal(offeringsAt(62.7),6);
  }
  assert.equal(captiveCountAt(8.7),1);
  assert.equal(captiveCountAt(62.7),7);
  assert.equal(captiveCountAt(98.8),11);
  assert.equal(captiveCountAt(107.75),12);
  if(s.ritual.baseLayer) {
   assert.equal(captiveCountAt(98.8,'base'),11);
   const shapes=new Set();
   let pose=[];
   ritual(new Proxy(ctx,{get:(obj,key)=>{
    if(key==='rotate')return angle=>pose.push(angle);
    if(key==='drawImage')return ()=>{
     if(pose.length===9){
      shapes.add(pose.map(angle=>angle.toFixed(2)).join(','));
      pose=[];
     }
    };
    return obj[key];
   }}),98.8,s.ritual,0,actors,'base');
   assert.equal(shapes.size,11);
  }
 }
 for(let seed=0;seed<1000;seed++){
  const slots=arrange(s,seed);
  let edge=0;
  for(const p of slots){
   assert(p.x-p.width>=edge && p.x+p.width<=1920,id+' '+seed);
   edge=p.x+p.width;
  }
 }
 MK.Stages.set(id);
 for(const t of [0,.5,1.3,3.8,5.2,30,1000]){
  for(const camera of [-480,0,480]){
   assert(MK.Stages.draw(ctx,t,camera));
   assert.equal(depth,0);
  }
 }
 console.log(s.name,'OK');
}
