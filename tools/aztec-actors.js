'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

module.exports = function buildActors(art, scene, tmp) {
  const sources = path.join(art, 'ritual');
  const spec = JSON.parse(fs.readFileSync(path.join(sources, 'rigs.json'), 'utf8'));
  const size = 384;
  const tile = size + 8;
  fs.mkdirSync(path.join(scene, 'ritual'), {recursive:true});
  const convert = (args, file) => execFileSync('convert', [...args, '-strip', '-depth', '8', file]);

  return Object.fromEntries(Object.entries(spec).map(([name, actor]) => {
    const input = path.join(tmp, name+'.miff');
    convert([path.join(sources,name+'.png'), '-fuzz','4%', '-trim','+repage','-resize','x'+size],input);
    const width = Number(execFileSync('identify',['-format','%w',input]));
    const atlas = ['-size', (tile*3)+'x'+(tile*3), 'xc:none'];
    let index = 0;
    function slice(polygon, joint, tip) {
      const px = polygon.map(p=>p[0]), py = polygon.map(p=>p[1]);
      const x = Math.max(0, Math.floor(Math.min(...px))-1);
      const y = Math.max(0, Math.floor(Math.min(...py))-1);
      const w = Math.min(width, Math.ceil(Math.max(...px))+1)-x;
      const h = Math.min(size, Math.ceil(Math.max(...py))+1)-y;
      const asset = path.join(tmp,name+'-'+index+'.miff');
      const vertices = polygon.map(([a,b])=>a+','+b).join(' ');
      convert([input,'(', '-size',width+'x'+size,'xc:black','-fill','white',
        '-draw','polygon '+vertices,'-alpha','copy',')','-compose','DstIn','-composite',
        '-crop',w+'x'+h+'+'+x+'+'+y,'+repage'],asset);
      const ax = (index%3)*tile+4, ay = Math.floor(index/3)*tile+4;
      index++;
      atlas.push('(',asset,')','-gravity','northwest','-geometry','+'+ax+'+'+ay,'-composite');
      return {rect:[ax,ay,w,h], anchor:[joint[0]-x,joint[1]-y], joint, tip};
    }
    function limb({joints:[start,hinge,tip],polygon}) {
      const vx = tip[0]-start[0], vy = tip[1]-start[1], length = Math.hypot(vx,vy);
      // Leave both cutouts a small pixel overlap at the joint to avoid gaps.
      function clip(direction) {
        const d = ([x,y])=>direction*((x-hinge[0])*vx+(y-hinge[1])*vy)/length+6;
        const points = [];
        for(let i=0;i<polygon.length;i++){
          const a=polygon[i], b=polygon[(i+1)%polygon.length];
          const da=d(a), db=d(b);
          if(da>=0) points.push(a);
          if((da<0)!==(db<0)) {
            const f=da/(da-db);
            points.push([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);
          }
        }
        return points;
      }
      return [slice(clip(-1),start,hinge),slice(clip(1),hinge,tip)];
    }
    const parts = {
      torso: slice(actor.torso.polygon,actor.torso.joint),
      arms: actor.arms.map(limb),
      legs: actor.legs.map(limb)
    };
    const asset = 'ritual/'+name+'.png';
    convert(atlas,path.join(scene,asset));
    return [name,{asset, height:actor.height, origin:actor.origin, size, parts}];
  }));
};
