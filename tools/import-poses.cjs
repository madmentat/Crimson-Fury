const fs=require('fs'),{execFileSync}=require('child_process');
const root='assets/fighters/';
const save=(path,data)=>fs.writeFileSync(root+path,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
const atlas=JSON.parse(fs.readFileSync(root+'atlas.json'));
const bindings={yumi:'ninja',kenji:'samurai'};
const groups=['stance','movement','defense','punch','kick','reaction','throw','down','finisher','victory'];
const ends=[4,10,14,19,24,28,31,36,42,48];
for(const id of Object.values(bindings)){
 const dir=root+id+'/';
 fs.mkdirSync(dir);
 const images={},animations={};
 for(const [key,i] of Object.entries(atlas.frames)){
  const group=groups[ends.findIndex(x=>i<x)];
  const file='frames/'+group+'/'+key+'.png';
  images[key]=file;
  fs.mkdirSync(dir+'frames/'+group,{recursive:true});
  execFileSync('convert',[root+id+'.webp','-crop','384x320+'+(384*(i%8))+'+'+(320*Math.floor(i/8)),'+repage',dir+file]);
 }
 for(const [src,dest] of [[root+id+'-ref.webp','reference.webp'],['assets/portraits/'+id+'.webp','portrait.webp']])fs.copyFileSync(src,dir+dest);
 function clip(name,sequence,loop=false){
  const frames=sequence.split(' ').map(item=>{
   const [image,ticks,x]=item.split(':');
   if(!images[image])throw Error(image);
   return {image,ticks:+ticks,...(x?{x:+x}:{})};
  });
  animations[name]={loop,frames};
 }
 clip('idle','idle:32 ready:8 idle:24',true);
 clip('intro','neutral:20 ready:12 armed:20 side:12 idle:12');
 clip('walk','idle:5 forward:7 ready:5 forward:5',true);
 clip('back','block:6 back:8 block:6',true);
 clip('jump','crouch:3 ready:4 jump:24 ready:5 crouch:4');
 clip('crouch','ready:3 crouch:8');
 clip('low_block','crouch:3 low_block:8');
 clip('block','idle:2 block:8');
 clip('blockstun','guard_hit:5 block:4');
 clip('hitstun','hit_head:5 hit_body:6 ready:5');
 clip('knockdown','knockdown:8 fall_back:6 fall_side:5 ko:10');
 clip('getup','ko:4 kneel:8 crouch:5 ready:3');
 clip('throw','grab:7 hold:12 throw:13 ready:8');
 clip('thrown','hit_body:10 knockdown:12 fall_back:8');
 clip('dizzy','dizzy:17 dizzy_alt:19',true);
 clip('finisher','hit_head:6 fall_back:10 fall_side:6 ko:12');
 clip('victory','ready:8 win:24 win_weapon:24 proud:30');
 clip('finish','armed:8 windup:12 slash:6 follow_through:8 finish:20');
 clip('dodge','idle:4 dodge:10 ready:6');
 clip('parry','armed:5 parry:10 armed:5');
 clip('run','forward:4 run:6 forward:4 ready:4',true);
 const attacks={LP:'jab',MP:'hook',HP:'uppercut',L:'sweep',H:'high_kick',K:'spin_kick',special:'overhead'};
 for(const hit of [...Object.values(attacks),'front_kick','dropkick','combo']){
  const prep=hit==='sweep'||hit==='uppercut'?'crouch':hit==='spin_kick'?'side':hit==='dropkick'?'jump':'ready';
  clip(hit,prep+':4 '+hit+':5:22 '+prep+':4 idle:4');
  animations[hit].frames[1].phase='active';
  animations[hit].frames[2].phase='recovery';
 }
 const supers=id==='samurai'?{sword_storm:'armed:10 windup:10 slash:8 follow_through:8 windup:8 slash:8 follow_through:12 armed:16 idle:10',demon_shadow:'dodge:8 run:8 spin_kick:8 windup:10 slash:8 follow_through:10 idle:8'}:{rage_storm:'ready:6 jab:6 hook:6 combo:6 high_kick:8 spin_kick:8 idle:8',titan_fist:'ready:8 crouch:8 uppercut:12 overhead:8 idle:8'};
 for(const [key,sequence] of Object.entries(supers))clip(key,sequence);
 save(id+'/character.json',{version:1,id,facing:'right',anchor:[192,312],height:276,portrait:'portrait.webp',portraitFacing:id==='ninja'?'right':'left',reference:'reference.webp',images,attacks,animations});
}
save('bindings.json',bindings);