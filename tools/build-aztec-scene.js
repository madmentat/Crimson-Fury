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

  const pyramid = strip('pyramid', source('pyramid'), ['-resize', '980x'], 470, 145);
  panel('pyramids', .36, [pyramid], [0]);

  const grove = strip('grove', source('jungle'), ['-resize', '1195x851!'], -935, -14);
  panel('jungle', .72, [
    {...grove, x: -1890, y: -38, flip: true}, grove,
    {...grove, x: 1660, y: -21, flip: true}, {...grove, x: 2710, y: -11}
  ]);

  const paving = strip('paving', source('court'), ['-resize', '3210x263!'], -645, 817);
  panel('ground', 1, extend(paving));

  const sunStone = sculpture('sun-stone', 325, 177, 848, 'calendar');
  const serpent = sculpture('serpent', 263, 1753, 847, 'heads');
  const head = sculpture('guardian', 329, -489, 850, 'heads');
  layers.props = [sunStone.prop, serpent.prop, head.prop];

  const scene = {
    scene_id: sceneId, name: 'Ацтек', resolution: [width,height], ground_anchor: [960,1080],
    layer_shift: 0, layers,
    layer_labels: {backdrop: 'Небо', clouds: 'Облака', far: 'Каменный город', pyramids: 'Ступенчатая пирамида',
      jungle: 'Джунгли', ground: 'Каменная площадь'},
    prop_groups: {calendar: 'Камень Солнца', heads: 'Каменные головы'},
    prop_slots: [sunStone, serpent],
    ritual: {layer:'pyramids', x:960, landing:327, foot:779, upperHalfWidth:92, lowerHalfWidth:169},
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
