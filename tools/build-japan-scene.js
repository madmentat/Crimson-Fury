'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {execFileSync} = require('child_process');
const root = path.join(__dirname, '..');
const art = path.join(__dirname, 'art', 'japan');
const sceneId = 'japan_osaka';
const dir = path.join(root, 'scenes', sceneId);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-osaka-'));
const width = 1920, height = 1080;
const layers = {}, panels = [];
const source = name => path.join(art, name + '.png');
const signed = n => (n >= 0 ? '+' : '') + n;
function convert(args, out) {
  execFileSync('convert', [...args, '-depth', '8', out]);
}

// Each strip is positioned once in world coordinates, then sliced at panel edges.
function panel(name, depth, strips, sections = [-width, 0, width]) {
  const pieces = [];
  for (const x of sections) {
    const asset = name + (x < 0 ? '-left' : x > 0 ? '-right' : '') + '.png';
    const args = ['-size', '1920x1080', 'xc:none'];
    for (const s of strips) {
      if (s.x >= x + width || s.x + s.width <= x) continue;
      args.push('(', s.image, ...(s.flip ? ['-flop'] : []), ')',
        '-geometry', signed(s.x - x) + signed(s.y), '-composite');
    }
    convert(args, path.join(dir, asset));
    pieces.push({asset, x, mirror:false});
  }
  layers[name] = name + '.png';
  panels.push({layer:name, depth, pieces});
}

function strip(id, image, transform, x, y, flip = false) {
  const out = path.join(tmp, id + '.miff');
  convert([image, ...transform], out);
  const w = Number(execFileSync('identify', ['-format', '%w', out]));
  return {image:out, x, y, width:w, flip};
}

function extend(s) {
  return [{...s, x:s.x - s.width, flip:true}, s, {...s, x:s.x + s.width, flip:true}];
}

// Matte the keep against the painted bank. Pines and blossoms remain in
// front of the granite base, including their irregular upper silhouette.
function keepAtBank() {
  const w = 2172, h = 724;
  const pixels = execFileSync('convert', [source('moat'), '-depth', '8', 'rgb:-'], {maxBuffer: w*h*3+1024});
  const edge = [];
  for (let x = 0; x < w; x++) {
    let count = 0, y = 353;
    for (; y < 520; y++) {
      const i = (w*y+x)*3, r = pixels[i], g = pixels[i+1], b = pixels[i+2];
      const pine = r < 142 && g < 151 && b < g * .98;
      const blossom = y > 378 && r > g + 22 && b > g * .89 && r > b + 8;
      count = pine || blossom ? count + 1 : 0;
      if (count === 3) break;
    }
    edge.push(y-2);
  }
  const mask = Buffer.alloc(w*h);
  for (let x = 0; x < w; x++) {
    const top = edge[Math.max(0,x-1)] + edge[x] + edge[Math.min(w-1,x+1)];
    for(let y=0;y<top/3;y++) mask[y*w+x]=255;
  }
  const matte = path.join(tmp, 'sky.pgm');
  fs.writeFileSync(matte, Buffer.concat([Buffer.from('P5\n2172 724\n255\n'), mask]));
  const full = path.join(tmp,'keep.miff');
  const cx = 687, cy = 98;
  convert(['-size','1920x1080','xc:none','(',source('osaka-keep'),'-resize','681x',
    '-channel','RGB','-fill','#c1ccba','-colorize','11%','+channel',')',
    '-geometry',signed(cx)+signed(cy),'-composite', '(',matte,'-resize','2780x',
    '-crop','1920x1080+758+0','+repage','-alpha','copy',')','-gravity','northwest',
    '-geometry','+0+0','-compose','DstIn','-composite'], full);
  return {image:full,width:1920,x:0,y:0};
}

// Полоска набережной дальнего берега (каменная стенка + земля с травой) из
// shore.png: «подножие» для замка и сакуры — корни и постамент тонут за ней.
// shore.png 2172x724, набережная на y 390..480; на канвас shore отмасштаби-
// рован ×1.28 и сдвинут на -758, поэтому координаты пересчитываются вручную.
function bankPatch(id, sx, sw, th) {
  const out = path.join(tmp, id + '.miff');
  convert([source('shore'), '-crop', sw + 'x90+' + sx + '+390', '+repage',
    '-resize', Math.round(sw * 1.28) + 'x' + th + '!'], out);
  return out;
}

function sprite(id, image, targetHeight, characters = '') {
  const args = [image];
  if (characters) {
    args.push('-font','/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc',
      '-pointsize','106','-gravity','northwest','-fill','#35281f');
    [...characters].forEach((ch,i)=>args.push('-annotate','+125+'+(138+i*121),ch));
  }
  convert([...args,'-resize','x'+targetHeight,'-background','none','-gravity','south',
    '-extent','360x390','-gravity','north','-extent','360x400'],path.join(dir, 'props', id + '.png'));
  return 'props/' + id + '.png';
}

try {
  fs.mkdirSync(path.join(dir,'props'), {recursive:true});
  const sky = strip('sky', source('clear-sky'), ['-resize','1920x1080!'], 0, 0);
  panel('backdrop', 0, [sky], [0]);

  const clouds = strip('clouds', source('cloud-band'), ['-resize','1920x466!'], 0, 0);
  panel('clouds', .09, [clouds], [0]);
  // The baked renderer needs adjacent tiles for the full wind cycle.
  panels[panels.length-1].pieces = [-width, 0, width].map(x => ({asset:'clouds.png', x, mirror:false}));

  const landscape = strip('landscape', source('shore'), ['-resize','2780x','-background','none',
    '-gravity','north','-extent','2780x1080'], -758, 0);
  panel('shore', .21, extend(landscape));
  /* Замок сажен на набережной дальнего берега: полоска набережной из shore
   * кладётся ВПЕРЁД замка — рваное матовое основание тонуло за ней. */
  panel('far', .21, [keepAtBank(),
    strip('far-bank', bankPatch('far-bank-src', 1000, 750, 130), [], 522, 480)], [0]);
  const leftTree = strip('left-tree',source('sakura'),['-resize','1500x'],-860,57);
  const rightTree = strip('right-tree',source('sakura'),['-resize','1330x'],1617,140);
  /* Сакура «сажается»: корневая отдушина тонет за полоской набережной,
   * а низ полоски прячется за каменной мостовой (panel ground рисуется позже).
   * Полоски кладутся ПОСЛЕ деревьев — перед их корнями. */
  panel('mid', .70, [leftTree,rightTree,
    strip('left-bank', bankPatch('left-bank-src', 900, 600, 100), [], -750, 745),
    strip('right-bank', bankPatch('right-bank-src', 200, 600, 100), [], 1580, 745)]);
  const gate = strip('gate',source('torii'),['-resize','500x'],58,370);
  panel('gate', .74, [gate], [0]);
  const paving = strip('paving',source('moat'),['-crop','2172x109+0+615','+repage','-resize','3258x296!'],-699,784);
  panel('ground', 1, extend(paving));

  const lantern = sprite('toro',source('lantern'),210);
  const keepSign = sprite('castle-sign',source('waymarker'),252,'大阪城');
  const blossomSign = sprite('blossom-sign',source('waymarker'),246,'桜並木');
  function slot(id, prop, x, propWidth, propHeight, group) {
    return {id,prop,x,y:847,scale:1,anchor:[180,390],width:propWidth,height:propHeight,depth:1,jitter:6,group};
  }
  const scene = {
    scene_id: sceneId, name:'Япония', resolution:[width,height],ground_anchor:[960,1080],layer_shift:0,
    layers:{...layers,props:[lantern,keepSign,blossomSign]},
    layer_labels:{backdrop:'Чистое небо',clouds:'Облака',shore:'Ров и дальний берег',far:'Замок Осака',mid:'Сакура',gate:'Тории',ground:'Каменная дорожка'},
    prop_groups:{lanterns:'Каменные фонари',signs:'Указатели'},
    prop_slots:[slot('west-lantern',lantern,492,55,210,'lanterns'),slot('castle-marker',keepSign,1582,68,252,'signs')],
    weather_params:{type:'none'},palette:['#77b6b9','#eaa3b0','#536652','#b24730','#f0dbc0'],
    constraints:{no_characters:true,transparent_props:true,same_scale:true,side_view:true,seamless_horizontal:false},
    panorama:{width:3840,panels,side_props:[
      slot('grove-marker',blossomSign,-402,66,246,'signs'),slot('east-lantern',lantern,2256,55,210,'lanterns')]}
  };
  fs.writeFileSync(path.join(dir, sceneId+'.json'), JSON.stringify(scene,null,2)+'\n');
  const catalogPath = path.join(root,'scenes','catalog.js');
  const catalog = JSON.parse(fs.readFileSync(catalogPath,'utf8').replace(/^const scenes=/,'').replace(/;\s*$/,''));
  const index = catalog.findIndex(s=>s.scene_id===sceneId);
  if(index<0) catalog.push(scene); else catalog[index]=scene;
  fs.writeFileSync(catalogPath,'const scenes='+JSON.stringify(catalog)+';\n');
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
