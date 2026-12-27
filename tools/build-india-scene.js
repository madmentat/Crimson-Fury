'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const art = path.join(__dirname, 'art', 'india');
const dir = path.join(root, 'scenes', 'india_slums');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-india-'));
const width = 1920;
const height = 1080;
const size = width + 'x' + height;
const panels = [];
const layers = {};

function convert(args, target) {
  execFileSync('convert', [...args, '-depth', '8', target]);
}

function section(name, strips) {
  const args = ['-size', size, 'xc:none'];
  for (const {file, transform = [], x, y} of strips) {
    const geometry = (x < 0 ? x : '+' + x) + (y < 0 ? y : '+' + y);
    args.push('(', file, ...transform, ')', '-gravity', 'northwest',
      '-geometry', geometry, '-compose', 'Over', '-composite');
  }
  convert(args, path.join(dir, name));
}

function simpleLayer(layer, depth, repeat) {
  const asset = layer + '.png';
  layers[layer] = asset;
  const positions = repeat ? [-width, 0, width] : [0];
  panels.push({layer, depth, pieces: positions.map(x => ({asset, x, mirror: x !== 0}))});
}

// Cut the continuous artwork in world coordinates. Reflection extends only
// the outer ends of the painting, never the joins between the three panels.
function panoramaLayer(layer, depth, source, transform, origin, top) {
  const file = path.join(scratch, layer + '.miff');
  convert([path.join(art, source), ...transform], file);
  const stripWidth = Number(execFileSync('identify', ['-format', '%w', file]));
  const pieces = [];
  for (const [suffix, x] of [['-left', -width], ['', 0], ['-right', width]]) {
    const asset = layer + suffix + '.png';
    const strips = [];
    for (const n of [-1, 0, 1]) {
      const left = origin + n * stripWidth - x;
      if (left < width && left + stripWidth > 0) {
        strips.push({file, transform: n ? ['-flop'] : [], x: left, y: top});
      }
    }
    section(asset, strips);
    pieces.push({asset, x, mirror: false});
  }
  layers[layer] = layer + '.png';
  panels.push({layer, depth, pieces});
}

function prop(id, source, pixelWidth, x, y, depth, group, jitter = 0) {
  const asset = 'props/' + id + '.png';
  const file = path.join(art, source + '.png');
  const [w, h] = execFileSync('identify', ['-format', '%w %h', file]).toString().split(' ').map(Number);
  convert([file, '-resize', pixelWidth + 'x', '-background', 'none',
    '-gravity', 'south', '-extent', '360x390', '-gravity', 'north', '-extent', '360x400'],
    path.join(dir, asset));
  return {id, group, prop: asset, x, y, anchor: [180, 390], scale: 1,
    width: Math.ceil(pixelWidth / 2), height: Math.round(pixelWidth * h / w), depth, jitter};
}

try {
  convert(['-size', '1920x522', 'gradient:#b59dab-#d1b2b4', '-gravity', 'north',
    '-background', '#d1b2b4', '-extent', size], path.join(dir, 'backdrop.png'));
  simpleLayer('backdrop', 0, true);

  section('clouds.png', [{file: path.join(art, 'sunset-clouds.png'),
    transform: ['-resize', '1920x'], x: 0, y: 0}]);
  simpleLayer('clouds', .09, true);
  section('far.png', [{file: path.join(art, 'city.png'),
    transform: ['-resize', '1920x'], x: 0, y: 98}]);
  simpleLayer('far', .24, true);
  section('temple.png', [{file: path.join(art, 'shiva-temple.png'),
    transform: ['-resize', '476x', '-channel', 'RGB', '-fill', '#d5b29d',
      '-colorize', '16%', '+channel', '-blur', '0x0.45'], x: 1038, y: 23}]);
  simpleLayer('temple', .40, false);
  panoramaLayer('mid', .68, 'street-front.png', ['-resize', '4518x'], -684, -4);
  panoramaLayer('ground', 1, 'street.png',
    ['-crop', '2172x158+0+566', '+repage', '-resize', '3758x274!'], -915, 815);

  const center = [
    prop('cow', 'zebu-west', 290, 252, 831, .82, 'cows', 9),
    prop('trash', 'sacks-drum', 334, 930, 836, .84, 'refuse', 7),
    prop('scooter', 'scooter', 268, 1422, 833, .82, 'scooter', 9)
  ];
  const sides = [
    prop('tyres-west', 'tyres', 263, -522, 834, .84, 'refuse'),
    prop('sacks-west', 'sacks-west', 230, -73, 833, .84, 'refuse'),
    prop('tyres-east', 'tyres-east', 349, 2063, 839, .84, 'refuse')
  ];
  layers.props = [...center, ...sides].map(p => p.prop);
  const scene = {
    scene_id: 'india_slums', name: 'Индия', resolution: [width, height],
    ground_anchor: [960, 1080], layer_shift: 0, layers,
    prop_groups: {cows: 'Корова', scooter: 'Скутер', refuse: 'Мусорные кучи'},
    prop_slots: center, weather_params: {type: 'none'},
    palette: ['#b97e46', '#477872', '#42352e', '#d8b786'],
    constraints: {no_characters: true, transparent_props: true, same_scale: true,
      side_view: true, seamless_horizontal: false},
    panorama: {width: 3840, panels, side_props: sides}
  };
  fs.writeFileSync(path.join(dir, 'india_slums.json'), JSON.stringify(scene, null, 2) + '\n');
  const catalogPath = path.join(root, 'scenes', 'catalog.js');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')
    .replace(/^const scenes=/, '').replace(/;\s*$/, ''));
  const index = catalog.findIndex(s => s.scene_id === scene.scene_id);
  if (index < 0) catalog.push(scene);
  else catalog[index] = scene;
  fs.writeFileSync(catalogPath, 'const scenes=' + JSON.stringify(catalog) + ';\n');
} finally {
  fs.rmSync(scratch, {recursive: true, force: true});
}
