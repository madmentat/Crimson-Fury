'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file));
const MK={},context=vm.createContext({MK,Image:class {
 set src(file){
   const b=read(file);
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
for(const id of ['tibet','greek_temple','soviet_blocks','petersburg','orthodox_church','india_slums','japan_osaka','egypt_oasis','aztec_city']){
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