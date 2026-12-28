'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const root = path.join(__dirname, '..');
const art = path.join(__dirname, 'art', 'egypt');
const sceneId = 'egypt_oasis';
const dir = path.join(root, 'scenes', sceneId);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-egypt-'));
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

function statue(id, pixelHeight, x, y) {
  const image = source(id);
  const asset = 'props/' + id + '.png';
  const [w, h] = execFileSync('identify', ['-format', '%w %h', image]).toString().split(' ').map(Number);
  convert([image, '-resize', 'x' + pixelHeight, '-background', 'none',
    '-gravity', 'south', '-extent', '360x390', '-gravity', 'north', '-extent', '360x400'],
    path.join(dir, asset));
  return {id, group:'statues', prop: asset, x, y, scale: 1, anchor: [180,390],
    width: Math.ceil(w * pixelHeight / h / 2), height: pixelHeight, depth: 1, jitter: 0};
}

try {
  fs.mkdirSync(path.join(dir, 'props'), {recursive: true});
  convert(['-size', '1920x650', 'gradient:#6fb7cf-#f3d9ac', '-background', '#f3d9ac',
    '-gravity', 'north', '-extent', size], path.join(dir, 'backdrop.png'));
  layers.backdrop = 'backdrop.png';
  panels.push({layer: 'backdrop', depth: 0, pieces: [{asset: layers.backdrop, x: 0, mirror: false}]});

  const clouds = strip('clouds', source('clouds'), ['-resize', '1840x'], 40, -36);
  const [tile] = panel('clouds', .075, [clouds], [0]);
  // Both renderers wrap the same cloud strip as it drifts over the arena.
  panels[panels.length - 1].pieces = [-width, 0, width].map(x => ({...tile, x}));

  const pyramids = strip('pyramids', source('pyramids'), ['-resize', '1190x',
    '-channel', 'RGB', '-fill', '#eee2c3', '-colorize', '13%', '+channel'], 398, 12);
  panel('pyramids', .16, [pyramids], [0]);
  const landscape = strip('landscape', source('dunes'), ['-resize', '3100x538!'], -590, 147);
  // Cut on the line where the dry dunes meet the painted banks.
  const duneHeight = 432;
  const dunes = strip('dune-band', landscape.file,
    ['-crop', '3100x' + duneHeight + '+0+0', '+repage'], landscape.x, landscape.y);
  const oasis = strip('oasis-band', landscape.file,
    ['-crop', '3100x' + (538 - duneHeight) + '+0+' + duneHeight, '+repage'],
    landscape.x, landscape.y + duneHeight);
  panel('dunes', .25, extend(dunes));
  panel('shore', .25, extend(oasis));

  const pond = strip('pond', source('pond'), ['-resize', '2220x230!', '-alpha', 'set',
    '(', '-size', '2220x230', 'gradient:black-white',
    '-fx', 'min(1,u*6)', '-alpha', 'copy', ')', '-compose', 'DstIn', '-composite'], -150, 594);
  panel('pond', 1, extend(pond));

  const palms = strip('palm', source('palm'), ['-resize', 'x494'], -90, 296);
  panel('palms', .48, [
    {...palms, x: -680, y: 242},
    palms,
    {...palms, x: 1275, y: 281, flip: true},
    {...palms, x: 2195, y: 205}
  ]);
  const court = strip('court', source('court'), ['-resize', '2210x823!'], -145, 25);
  const openingLeft = 591;
  const openingRight = 1329;
  const leftWidth = openingLeft - court.x;
  const rightStart = openingRight - court.x;
  const leftWall = strip('west-wall', court.file, ['-crop', leftWidth+'x823+0+0', '+repage'],
    court.x, court.y);
  const rightWall = strip('east-wall', court.file,
    ['-crop', (court.width-rightStart)+'x823+'+rightStart+'+0', '+repage'], openingRight, court.y);
  const endPost = strip('pond-end', source('court'), ['-crop', '57x184+323+526', '+repage',
    '-resize', '67x226!'], openingLeft - 46, 605);
  const [westCourt,,eastCourt] = extend(court);
  panel('mid', 1, [westCourt, leftWall, rightWall, eastCourt,
    endPost, {...endPost,x:openingRight - 21,flip:true}]);
  const paving = strip('paving', source('floor'), ['-resize', '3180x271!'], -630, 809);
  panel('ground', 1, extend(paving));

  const anubis = statue('anubis', 368, 343, 844);
  const priest = statue('priest', 342, 1665, 844);
  layers.props = [anubis.prop, priest.prop];

  const scene = {
    scene_id: sceneId, name: 'Египет', resolution: [width,height], ground_anchor: [960,1080],
    layer_shift: 0, layers,
    layer_labels: {backdrop: 'Небо', clouds: 'Облака', dunes: 'Барханы', shore: 'Вода и берег оазиса',
      pyramids: 'Пирамиды', pond:'Пруд во дворе', palms: 'Пальмы и папирус', mid: 'Колонны и расписные стены',
      ground: 'Каменная дорожка'},
    prop_groups: {statues: 'Расписные статуи'},
    prop_slots: [anubis, priest],
    weather_params: {type: 'none'},
    palette: ['#6fb7cf','#eac98f','#36928c','#bb4c33','#244750'],
    constraints: {no_characters: true, transparent_props: true, same_scale: true,
      side_view: true, seamless_horizontal: false},
    panorama: {width: 3840, panels, side_props: [
      {...priest, id:'west-priest', x: -525}, {...anubis, id:'east-anubis', x: 2390}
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
