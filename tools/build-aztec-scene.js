'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const root = path.join(__dirname, '..');
const art = path.join(__dirname, 'art', 'aztec');
const sceneId = 'aztec_city';
const dir = path.join(root, 'scenes', sceneId);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-aztec-'));
const width = 1920;
const height = 1080;
const size = width + 'x' + height;
const panels = [];
const layers = {};

const source = name => path.join(art, name + '.png');
const signed = n => (n >= 0 ? '+' : '') + n;
function convert(args, out) {
  execFileSync('convert', [...args, '-strip', '-depth', '8', out]);
}

function strip(name, image, transforms, x, y) {
  const file = path.join(tmp, name + '.miff');
  convert([image, ...transforms], file);
  const w = Number(execFileSync('identify', ['-format', '%w', file]));
  return {file, x, y, width: w};
}

function extend(s) {
  return [{...s, x: s.x - s.width, flip: true}, s, {...s, x: s.x + s.width, flip: true}];
}

// Crop each layer at the same section boundaries after positioning it in world space.
function panel(layer, depth, strips, sections = [-width, 0, width]) {
  const pieces = [];
  for (const x of sections) {
    const suffix = x < 0 ? '-left' : x > 0 ? '-right' : '';
    const asset = layer + suffix + '.png';
    const args = ['-size', size, 'xc:none'];
    for (const s of strips) {
      if (s.x >= x + width || s.x + s.width <= x) continue;
      args.push('(', s.file, ...(s.flip ? ['-flop'] : []), ')',
        '-gravity', 'northwest', '-geometry', signed(s.x - x) + signed(s.y), '-composite');
    }
    convert(args, path.join(dir, asset));
    pieces.push({asset, x, mirror: false});
  }
  layers[layer] = layer + '.png';
  panels.push({layer, depth, pieces});
  return pieces;
}

function sculpture(id, pixelHeight, x, y, group) {
  const image = source(id);
  const asset = 'props/' + id + '.png';
  const [w, h] = execFileSync('identify', ['-format', '%w %h', image]).toString().split(' ').map(Number);
  convert([image, '-resize', '350x' + pixelHeight, '-background', 'none',
    '-gravity', 'south', '-extent', '360x390', '-gravity', 'north', '-extent', '360x400'],
    path.join(dir, asset));
  return {id, group, prop: asset, x, y, scale: 1, anchor: [180,390],
    width: Math.ceil(Math.min(350, w * pixelHeight / h) / 2), height: Math.min(pixelHeight, Math.round(350 * h / w)), depth: 1, jitter: 0};
}

try {
  fs.mkdirSync(path.join(dir, 'props'), {recursive: true});
  convert(['-size', '1920x710', 'gradient:#6ba3ad-#d7c89f', '-background', '#d7c89f',
    '-gravity', 'north', '-extent', size], path.join(dir, 'backdrop.png'));
  layers.backdrop = 'backdrop.png';
  panels.push({layer: 'backdrop', depth: 0, pieces: [{asset: layers.backdrop, x: 0, mirror: false}]});

  const clouds = strip('clouds', path.join(art, '..', 'egypt', 'clouds.png'),
    ['-flop', '-resize', '1780x390!'], 70, 32);
  const [tile] = panel('clouds', .07, [clouds], [0]);
  panels[panels.length - 1].pieces = [-width, 0, width].map(x => ({...tile, x}));

  const city = strip('city', source('city'), ['-resize', '2390x864!'], -235, -17);
  panel('far', .23, extend(city));

  const pyramidArt = source('pyramid-low');
  const pyramid = strip('pyramid', pyramidArt,
    ['-crop','1536x814+0+210','+repage','-resize','1320x527!'], 300, 298);
  const deck = strip('summit-deck', pyramidArt,
    ['-crop','588x20+471+205','+repage','-resize','552x38!'], 684, 272);
  panel('pyramids', .36, [deck,pyramid], [0]);

  const tower = strip('temple', pyramidArt,
    ['-crop','534x211+501+0','+repage','-resize','332x139!'], 794, 149);
  panel('temple', .36, [tower], [0]);

  const bowl = strip('offering', source('bowl-underside'), ['-fuzz','4%','-trim','+repage','-resize','56x44!'], 824, 260);
  panel('offering', .36, [bowl], [0]);

  const rim = strip('parapet', pyramidArt,
    ['-crop','160x45+457+221','+repage','-resize','154x38!'], 685, 275);
  panel('parapet', .36, [rim,{...rim,x:1081,flip:true}], [0]);

  const grove = strip('grove', source('jungle'), ['-resize', '1195x851!'], -935, -14);
  panel('jungle', .72, [
    {...grove, x: -1890, y: -38, flip: true}, grove,
    {...grove, x: 1660, y: -21, flip: true}, {...grove, x: 2710, y: -11}
  ]);

  const paving = strip('paving', source('court'), ['-resize', '3210x263!'], -645, 817);
  const contactShade = path.join(tmp,'contact-shade.miff');
  convert(['-size','1470x96','xc:none','-fill','rgba(32,23,23,.64)',
    '-draw','ellipse 735,27 653,16 0,360','-channel','RGBA','-blur','0x12','+channel'],contactShade);
  /* Тень и трупы (base-пасс ритуала) рисуются ДО мостовой: синие человечки
     лежат за задней кромкой площади, а не поверх неё. */
  panel('foundation', .36, [{file:contactShade, x:225, y:793, width:1470}], [0]);
  panel('ground', 1, extend(paving));

  const sunStone = sculpture('sun-stone', 325, 177, 848, 'calendar');
  const serpent = sculpture('serpent', 263, 1753, 847, 'heads');
  const head = sculpture('guardian', 329, -489, 850, 'heads');
  layers.props = [sunStone.prop, serpent.prop, head.prop];

  const actors = require('./aztec-actors')(art, dir, tmp);
  const scene = {
    scene_id: sceneId, name: 'Ацтек', resolution: [width,height], ground_anchor: [960,1080],
    layer_shift: 0, layers,
    layer_labels: {backdrop: 'Небо', clouds: 'Облака', far: 'Каменный город', pyramids: 'Ступенчатая пирамида',
      temple: 'Храм на вершине', offering: 'Ритуальная чаша', parapet: 'Каменный парапет',
      jungle: 'Джунгли', ground: 'Каменная площадь',foundation:'Тень у подножия'},
    prop_groups: {calendar: 'Камень Солнца', heads: 'Каменные головы'},
    prop_slots: [sunStone, serpent],
    ritual: {layer:'pyramids', frontLayer:'parapet', bowlLayer:'offering', baseLayer:'foundation', x:960, landing:299, foot:793,
      upperHalfWidth:134, lowerHalfWidth:327, bowl:{x:-108, rim:266}, actors},
    weather_params: {type: 'none'},
    palette: ['#6ba3ad','#7b503f','#9a3723','#18665c','#879b54'],
    constraints: {no_characters: true, transparent_props: true, same_scale: true,
      side_view: true, seamless_horizontal: false},
    panorama: {width: 3840, panels, side_props: [
      head, {...head, id:'east-guardian', x: 2415}
    ]}
  };

  fs.writeFileSync(path.join(dir, sceneId + '.json'), JSON.stringify(scene,null,2) + '\n');
  const catalogPath = path.join(root, 'scenes', 'catalog.js');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8').replace(/^const scenes=/, '').replace(/;\s*$/, ''));
  const index = catalog.findIndex(s => s.scene_id === sceneId);
  if (index < 0) catalog.push(scene);
  else catalog[index] = scene;
  fs.writeFileSync(catalogPath, 'const scenes=' + JSON.stringify(catalog) + ';\n');
} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
