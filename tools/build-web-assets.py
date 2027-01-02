#!/usr/bin/env python3
"""Build content-addressed WebP packages for arenas, fighters and effects."""
import hashlib
import io
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/web-pack'
OUT.mkdir(exist_ok=True)


def read_json(path):
    return json.loads((ROOT / path).read_text())


def encode(image, stem, quality=90):
    buf = io.BytesIO()
    image.save(buf, 'WEBP', quality=quality, method=4)
    data = buf.getvalue()
    name = f'{stem}-{hashlib.sha256(data).hexdigest()[:12]}.webp'
    path = OUT / name
    if not path.exists():
        path.write_bytes(data)
    return path.relative_to(ROOT).as_posix()


def stage_paths(scene):
    layers = scene['layers']
    panorama = scene.get('panorama', {})
    paths = [piece['asset'] for panel in panorama.get('panels', []) for piece in panel['pieces']]
    if not panorama:
        paths.extend(layers.get(name) for name in ('backdrop', 'celestial', 'clouds', 'far', 'mid', 'ground'))
    paths.extend(layers.get(name) for name in ('weather', 'lighting'))
    paths.extend(scene.get('weather_params', {}).get(name) for name in ('mist', 'particles'))
    paths.extend(slot['prop'] for slot in scene.get('prop_slots', []) + panorama.get('side_props', []))
    paths.extend(rig['asset'] for rig in scene.get('ritual', {}).get('actors', {}).values())
    return dict.fromkeys(path for path in paths if path)


def load_image(path):
    with Image.open(ROOT / path) as im:
        return im.convert('RGBA')


def write_fighter(skin):
    folder = Path('assets/fighters') / skin
    data = read_json(folder / 'character.json')
    packed = pack_fighter_art(folder, skin, data['images'], data['portrait'])
    for appearance in data.get('appearances', []):
        if 'asset' in appearance:
            key = appearance['asset']
            packed[key] = pack_fighter_art(folder, f'{skin}-{key}',
                                          {**data['images'], **appearance['images']},
                                          appearance['portrait'])
    return packed


def pack_fighter_art(folder, stem, images, portrait_path):
    names = list(dict.fromkeys(images.values()))
    width, height, cols, per_atlas = 384, 320, 8, 48
    pages = []
    for offset in range(0, len(names), per_atlas):
        batch = names[offset:offset + per_atlas]
        atlas = Image.new('RGBA', (cols * width, ((len(batch) + cols - 1) // cols) * height))
        for idx, path in enumerate(batch):
            atlas.paste(load_image(folder / path), (idx % cols * width, idx // cols * height))
        pages.append({'url': encode(atlas, f'{stem}-{offset // per_atlas}', 92), 'frames': batch})
    portrait = load_image(folder / portrait_path).convert('RGB')
    portrait.thumbnail((440, 440), Image.Resampling.LANCZOS)
    return {'pages': pages, 'portrait': encode(portrait, f'{stem}-portrait', 89), 'columns': cols,
            'width': width, 'height': height}


def write_remains():
    folder = Path('assets/effects/remains')
    data = read_json(folder / 'sprites.json')
    width, height = data['size']
    packed = {}
    for kind, atlas in data['atlases'].items():
        columns, frames = atlas['columns'], atlas['frames']
        rows = (len(frames) + columns - 1) // columns
        image = Image.new('RGBA', (width * columns, height * rows))
        for i, frame in enumerate(frames):
            cell = load_image(folder / 'frames' / f'{frame}.png')
            if cell.size != (width, height):
                raise ValueError(f'{frame}: incorrect sprite dimensions {cell.size}')
            image.paste(cell, (i % columns * width, i // columns * height))
        packed[kind] = {**atlas, 'url': encode(image, f'remains-{kind}', 94)}
    return {**data, 'atlases': packed}


if __name__ == '__main__':
    source = (ROOT / 'scenes/catalog.js').read_text().split('=', 1)[1].strip().rstrip(';')
    stages = {}
    for scene in json.loads(source):
        scene_id = scene['scene_id']
        stages[scene_id] = {}
        for path in stage_paths(scene):
            original = Path('scenes') / scene_id / path
            stem = scene_id + '-' + Path(path).stem
            stages[scene_id][path] = encode(load_image(original), stem)
    fighters = {skin: write_fighter(skin) for skin in sorted(set(read_json('assets/fighters/bindings.json').values()))}
    manifest = json.dumps({'stages': stages, 'fighters': fighters, 'remains': write_remains()},
                          ensure_ascii=False, separators=(',', ':'))
    (OUT / 'manifest.js').write_text('globalThis.CrimsonAssets=' + manifest + ';\n')
    print(f'{len(stages)} arenas, {len(fighters)} fighter packs')
