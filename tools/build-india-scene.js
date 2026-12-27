'use strict';
// Rebuild the street panorama from its source painting with ImageMagick.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const dir = path.join(root, 'scenes/india_slums');
const art = path.join(__dirname, 'art/india');
function convert(args, file) {
  execFileSync('convert', [...args, '-depth', '8', path.join(dir, file)]);
}

const panelWidth = 1920;
const panelHeight = 1080;
const panels = [{layer:'backdrop', depth:0.62, pieces:[]}, {layer:'ground', depth:0.685, pieces:[]}];
for (const [suffix, offset] of [['-left', -660], ['-right', 660], ['', 0]]) {
  const width = offset === 0 ? panelWidth : Math.abs(offset);
  const x = offset < 0 ? 0 : offset > 0 ? 2580 : 660;
  const crop = [path.join(art,'street.png'), '-resize','3240x1080!', '-crop',
    `${width}x${panelHeight}+${x}+0`, '+repage',
    '-background','none','-gravity',offset > 0 ? 'east' : 'west','-extent','1920x1080'];
  for (const panel of panels) {
    const file = panel.layer + suffix + '.png';
    if (panel.layer === 'ground') {
      // Feather only the open road below the hooves, where the depth changes.
      convert([...crop,'(', '-size','1x32','gradient:black-white',
        '-background','white','-gravity','north','-splice','0x855',
        '-fill','black','-draw','rectangle 0,0 0,854',
        '-gravity','north','-extent','1x1080','-scale','1920x1080!',')',
        '-alpha','off','-compose','CopyOpacity','-composite',
        '-background','black','-alpha','background', ...(offset === 0 ? [] : ['-gravity',offset > 0 ? 'east' : 'west','-crop','660x1080+0+0','+repage','-background','none','-extent','1920x1080'])],file);
    } else {
      convert(crop,file);
    }
    panel.pieces.push({asset:file,x:offset,mirror:false});
  }
}
convert([path.join(art,'refuse.png'),'-trim','+repage','-resize','350x184',
  '-background','none','-gravity','south','-extent','360x390',
  '-gravity','north','-extent','360x400'],'props/trash.png');

const heap = (id,x,y,scale) => ({id,x,y,scale,prop:'props/trash.png',anchor:[180,390],
  height:Math.round(150*scale),width:Math.ceil(175*scale),jitter:16});
const scene = {
  scene_id:'india_slums', name:'Индия', resolution:[1920,1080],ground_anchor:[960,1080],layer_shift:0,
  layers:{backdrop:'backdrop.png',ground:'ground.png',props:['props/trash.png']},
  prop_slots:[heap('heap',235,842,1.08)],
  weather_params:{type:'none'},palette:['#b97e46','#477872','#42352e','#d8b786'],
  constraints:{no_characters:true,transparent_props:true,same_scale:true,side_view:true,seamless_horizontal:false},
  panorama:{width:3840,panels,side_props:[heap('heap_east',2380,844,.82)]}
};
fs.writeFileSync(path.join(dir,'india_slums.json'),JSON.stringify(scene,null,2)+'\n');
const catalogPath = path.join(root,'scenes/catalog.js');
const catalog = JSON.parse(fs.readFileSync(catalogPath,'utf8').replace(/^const scenes=/,'').replace(/;\s*$/,''));
const index = catalog.findIndex(s=>s.scene_id===scene.scene_id);
if (index<0) catalog.push(scene); else catalog[index]=scene;
fs.writeFileSync(catalogPath,'const scenes='+JSON.stringify(catalog)+';\n');
