'use strict';
/*
 * Crimson Fury — жёсткий контракт паков спрайтов.
 *
 * Правила лежат в assets/fighters/contract.json, а не в этом скрипте:
 * скрипт только проверяет их для всех паков, включая ещё не привязанные
 * к игре.  Черновики (drafts) и готовые, но не привязанные паки (unbound)
 * перечислены в контракте явно.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'assets', 'fighters');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function loadContract(root = ROOT) {
  const contract = readJson(path.join(root, 'contract.json'));
  if (!contract || contract.version !== 1) {
    throw Error('contract.json: ожидается version 1');
  }
  if (!Array.isArray(contract.baseGroups) || !contract.baseGroups.length) {
    throw Error('contract.json: baseGroups пуст');
  }
  if (!Array.isArray(contract.frameSize) || contract.frameSize.length !== 2) {
    throw Error('contract.json: frameSize должен быть [ширина, высота]');
  }
  if (!Array.isArray(contract.packAnchor) || contract.packAnchor.length !== 2) {
    throw Error('contract.json: packAnchor должен быть [x, y]');
  }
  return contract;
}

function nonEmptyFile(file) {
  try {
    const st = fs.statSync(file);
    return st.isFile() && st.size > 0;
  } catch (_) {
    return false;
  }
}

function pngSize(file) {
  let fd;
  try {
    const head = Buffer.alloc(24);
    fd = fs.openSync(file, 'r');
    if (fs.readSync(fd, head, 0, head.length, 0) !== head.length) return null;
    if (!head.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
    return {width: head.readUInt32BE(16), height: head.readUInt32BE(20)};
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function walkFrames(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  (function walk(current) {
    for (const entry of fs.readdirSync(current, {withFileTypes: true})) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) {
        out.push(path.relative(dir, full).replace(/\\/g, '/'));
      }
    }
  })(dir);
  return out.sort();
}

function checkAll(options = {}) {
  const root = options.root || ROOT;
  const contract = options.contract || loadContract(root);
  const errors = [];
  const warnings = [];
  const infos = [];
  const packs = [];
  let bindings = {};
  try {
    bindings = readJson(path.join(root, 'bindings.json'));
  } catch (error) {
    errors.push(`bindings.json не читается: ${error.message}`);
  }
  const drafts = new Set(contract.drafts || []);
  const unbound = new Set(contract.unbound || []);

  if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings)) {
    errors.push('bindings.json: ожидается объект "игровой id -> папка пака"');
    bindings = {};
  } else {
    for (const [key, id] of Object.entries(bindings)) {
      if (typeof id !== 'string' || !id) {
        errors.push(`bindings.json: ${key} не указывает папку пака`);
        continue;
      }
      if (drafts.has(id)) errors.push(`bindings.json: ${key} ссылается на черновик ${id}`);
      if (!nonEmptyFile(path.join(root, id, 'character.json'))) {
        errors.push(`bindings.json: ${key} -> ${id}, но пака с character.json нет`);
      }
    }
  }
  const boundIds = new Set(Object.values(bindings));
  for (const id of unbound) {
    if (boundIds.has(id)) errors.push(`contract.json: ${id} одновременно в bindings и unbound`);
  }

  const dirs = fs.readdirSync(root, {withFileTypes: true})
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();

  for (const id of dirs) {
    const dir = path.join(root, id);
    const characterFile = path.join(dir, 'character.json');
    if (!nonEmptyFile(characterFile)) {
      if (drafts.has(id)) {
        infos.push(`[draft] ${id}: нет character.json — пак пока не проверяется`);
        continue;
      }
      errors.push(`${id}: нет character.json (добавьте пак в contract.json.drafts, если это черновик)`);
      continue;
    }
    if (drafts.has(id)) {
      warnings.push(`${id}: указан в drafts, но character.json уже есть`);
    }
    packs.push(checkPack(id, dir, contract, {bound: boundIds.has(id), unbound: unbound.has(id)}));
  }

  for (const pack of packs) {
    for (const error of pack.errors) errors.push(`${pack.id}: ${error}`);
    for (const warning of pack.warnings) warnings.push(`${pack.id}: ${warning}`);
    for (const info of pack.infos) infos.push(info);
  }

  for (const pack of packs) {
    if (!pack.bound && !pack.unbound && !drafts.has(pack.id)) {
      errors.push(`${pack.id}: готовый пак не привязан в bindings.json и не указан в contract.json.unbound`);
    }
  }

  return {contract, errors, warnings, infos, packs};
}

function checkPack(id, dir, contract, status) {
  const errors = [];
  const warnings = [];
  const infos = [];
  const base = new Set(contract.baseGroups);
  let data;
  try {
    data = readJson(path.join(dir, 'character.json'));
  } catch (error) {
    return {id, ...status, errors: [`character.json не читается: ${error.message}`], warnings, infos};
  }

  const requiredFiles = contract.requiredFiles || [];
  for (const file of requiredFiles) {
    if (!nonEmptyFile(path.join(dir, file))) errors.push(`нет обязательного файла ${file}`);
  }
  if (contract.frameDir) {
    if (!fs.existsSync(path.join(dir, contract.frameDir))) {
      errors.push(`нет каталога ${contract.frameDir}/`);
    }
  }

  if (data.id !== id) errors.push(`id в character.json = ${JSON.stringify(data.id)}, папка = ${id}`);
  if (data.version !== contract.packVersion) {
    errors.push(`version = ${JSON.stringify(data.version)}, нужен ${contract.packVersion}`);
  }
  if (data.facing !== contract.packFacing) {
    errors.push(`facing = ${JSON.stringify(data.facing)}, нужен ${JSON.stringify(contract.packFacing)}`);
  }
  if (!Array.isArray(data.anchor) ||
      data.anchor[0] !== contract.packAnchor[0] || data.anchor[1] !== contract.packAnchor[1]) {
    errors.push(`anchor = ${JSON.stringify(data.anchor)}, нужен ${JSON.stringify(contract.packAnchor)}`);
  }
  if (!Number.isFinite(data.height) || data.height <= 0) {
    errors.push('height должен быть положительным числом');
  }
  if (data.portrait !== 'portrait.webp') {
    errors.push(`portrait = ${JSON.stringify(data.portrait)}, нужен "portrait.webp"`);
  }
  if (!['left', 'right'].includes(data.portraitFacing)) {
    errors.push('portraitFacing должен быть "left" или "right"');
  }
  if (data.reference) {
    if (typeof data.reference !== 'string' || !nonEmptyFile(path.join(dir, data.reference))) {
      errors.push(`reference ${JSON.stringify(data.reference)} не найден`);
    }
  }

  if (!data.images || typeof data.images !== 'object' || Array.isArray(data.images)) {
    errors.push('images: ожидается объект');
    return {id, ...status, errors, warnings, infos};
  }

  const allowed = new Set([...contract.baseGroups, ...(contract.extraGroups?.[id] || [])]);
  const groupCounts = Object.fromEntries(contract.baseGroups.map((group) => [group, 0]));
  const referenced = new Set();
  const frameDir = contract.frameDir || 'frames';
  const frameExt = contract.frameExtension || '.png';
  const imageNames = Object.keys(data.images);
  if (data.imageLayout !== undefined) {
    if (!data.imageLayout || typeof data.imageLayout !== 'object' || Array.isArray(data.imageLayout)) {
      errors.push('imageLayout: ожидается объект');
    } else {
      for (const [name, layout] of Object.entries(data.imageLayout)) {
        const key = `imageLayout.${name}`;
        if (!Object.hasOwn(data.images, name)) errors.push(`${key}: кадр отсутствует в images`);
        if (!layout || typeof layout !== 'object' || Array.isArray(layout)) {
          errors.push(`${key}: ожидается объект`);
          continue;
        }
        const {scale, anchor, muzzle, shackle} = layout;
        if (scale !== undefined && (!Number.isFinite(scale) || scale <= 0)) {
          errors.push(`${key}.scale: ожидается положительное число`);
        }
        if (anchor !== undefined && (!Array.isArray(anchor) || anchor.length !== 2 || !anchor.every(Number.isFinite))) {
          errors.push(`${key}.anchor: ожидается пара координат`);
        }
        if (muzzle !== undefined && (!Array.isArray(muzzle) || muzzle.length !== 2 || !muzzle.every(Number.isFinite))) {
          errors.push(`${key}.muzzle: ожидается пара координат`);
        }
        if (shackle !== undefined && (!Array.isArray(shackle) || shackle.length !== 2 || !shackle.every(Number.isFinite))) {
          errors.push(`${key}.shackle: ожидается пара координат`);
        }
      }
    }
  }

  const files=Object.entries(data.images).map(([name,rel])=>[name,rel,'images',true]);
  for (const [i,art] of (data.appearances || []).entries()) {
    const source='appearances.'+i;
    if (!art.asset) continue;
    if (!art.portrait || path.basename(art.portrait)!==art.portrait || !nonEmptyFile(path.join(dir,art.portrait))) {
      errors.push(`${source}.portrait: портрет скина отсутствует`);
    }
    for (const [name,rel] of Object.entries(art.images || {})) {
      if (!Object.hasOwn(data.images,name)) errors.push(`${source}.images.${name}: кадр отсутствует в images`);
      files.push([name,rel,source+'.images',false]);
    }
  }

  for (const [name, rel, source, canonical] of files) {
    if (typeof rel !== 'string' || !rel) {
      errors.push(`${source}.${name}: пустой путь`);
      continue;
    }
    if (rel.includes('\\') || rel.startsWith('/') || rel.split('/').includes('..')) {
      errors.push(`${source}.${name}: недопустимый путь ${JSON.stringify(rel)}`);
      continue;
    }
    const parts = rel.split('/');
    if (parts[0] !== frameDir || parts.length < 3) {
      errors.push(`${source}.${name}: путь ${JSON.stringify(rel)} должен быть ${frameDir}/<группа>/.../${name}${frameExt}`);
      continue;
    }
    const group = parts[1];
    if (!allowed.has(group)) {
      errors.push(`${source}.${name}: группа ${JSON.stringify(group)} не входит в базовые или разрешённые уникальные (${[...allowed].join(', ')})`);
    }
    if (path.extname(rel).toLowerCase() !== frameExt.toLowerCase()) {
      errors.push(`${source}.${name}: расширение должно быть ${frameExt}`);
    }
    referenced.add(rel);
    if (canonical && base.has(group)) groupCounts[group] += 1;

    const file = path.join(dir, rel);
    if (!nonEmptyFile(file)) {
      errors.push(`${source}.${name}: нет файла ${rel}`);
      continue;
    }
    const size = pngSize(file);
    if (!size) {
      errors.push(`${source}.${name}: ${rel} не является PNG`);
    } else if (size.width !== contract.frameSize[0] || size.height !== contract.frameSize[1]) {
      errors.push(`${source}.${name}: ${rel} имеет размер ${size.width}x${size.height}, нужен ${contract.frameSize[0]}x${contract.frameSize[1]}`);
    }
  }

  for (const group of contract.baseGroups) {
    if (groupCounts[group] === 0) {
      errors.push(`базовая группа ${frameDir}/${group}/ пуста (нет ни одного images-кадра)`);
    }
  }
  const framesRoot = path.join(dir, frameDir);
  if (fs.existsSync(framesRoot) && fs.statSync(framesRoot).isDirectory()) {
    for (const entry of fs.readdirSync(framesRoot, {withFileTypes: true})) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        if (!allowed.has(entry.name)) {
          errors.push(`каталог ${frameDir}/${entry.name}/ не входит в базовые или разрешённые уникальные группы`);
        }
      } else if (entry.isFile()) {
        errors.push(`файл ${frameDir}/${entry.name} лежит прямо в ${frameDir}/ — нужна группа`);
      }
    }
  }

  const animations = data.animations;
  if (!animations || typeof animations !== 'object' || Array.isArray(animations)) {
    errors.push('animations: ожидается объект');
    return {id, ...status, errors, warnings, infos};
  }
  for (const key of contract.requiredAnimations || []) {
    if (!animations[key]) errors.push(`нет обязательной анимации ${key}`);
  }
  for (const [kind, map] of [['attacks', data.attacks || {}], ['airAttacks', data.airAttacks || {}],
    ['supers', data.supers || {}]]) {
    for (const [key, clip] of Object.entries(map)) {
      if (!animations[clip]) errors.push(`${kind}.${key} -> ${clip}: нет такой анимации`);
    }
  }
  for (const [name, clip] of Object.entries(animations)) {
    if (!clip || !Array.isArray(clip.frames) || !clip.frames.length) {
      errors.push(`animations.${name}: пустая серия`);
      continue;
    }
    for (const [index, frame] of clip.frames.entries()) {
      if (!frame || typeof frame !== 'object') {
        errors.push(`animations.${name}[${index}]: кадр не объект`);
        continue;
      }
      if (!frame.image || !Object.prototype.hasOwnProperty.call(data.images, frame.image)) {
        errors.push(`animations.${name}[${index}]: image ${JSON.stringify(frame.image)} нет в images`);
      }
      if (!Number.isInteger(frame.ticks) || frame.ticks <= 0) {
        errors.push(`animations.${name}[${index}]: ticks должен быть целым > 0`);
      }
      if (frame.spear !== undefined && (!Array.isArray(frame.spear) || frame.spear.length !== 3 || !frame.spear.every(Number.isFinite))) {
        errors.push(`animations.${name}[${index}].spear: ожидаются координаты хвата и угол`);
      }
      if (frame.spearShift !== undefined && (!frame.spear || !Number.isFinite(frame.spearShift) || frame.spearShift<0)) {
        errors.push(`animations.${name}[${index}].spearShift: ожидается положительный сдвиг древка с заданным хватом`);
      }
      if (frame.edge !== undefined && (!Array.isArray(frame.edge) || frame.edge.length !== 5 ||
          !frame.edge.every(Number.isFinite) || frame.edge[4] <= 0 || frame.phase !== 'active')) {
        errors.push(`animations.${name}[${index}].edge: ожидается активный отрезок с положительным радиусом`);
      }
      for (const [where, pose] of [['frame', frame], ['partner', frame.partner]]) {
        if (where === 'partner' && !pose) continue;
        if (pose && pose.image && !Object.prototype.hasOwnProperty.call(data.images, pose.image)) {
          errors.push(`animations.${name}[${index}].${where}: image ${JSON.stringify(pose.image)} нет в images`);
        }
      }
    }
  }

  const actual = walkFrames(path.join(dir, frameDir));
  const orphans = actual.filter((rel) => !referenced.has(`${frameDir}/${rel}`));
  if (orphans.length) {
    warnings.push(`файлы вне images (не используются как кадры): ${orphans.map((rel) => `${frameDir}/${rel}`).join(', ')}`);
  }

  infos.push(`[${status.bound ? 'bind' : status.unbound ? 'unbound' : 'draft'}] ${id}: ${imageNames.length} кадров, ${Object.keys(animations).length} серий, уникальные группы: ${(contract.extraGroups?.[id] || []).join(', ') || 'нет'}`);
  return {id, ...status, errors, warnings, infos};
}

function formatResult(result) {
  return [
    ...result.infos,
    ...result.warnings.map((warning) => `warning: ${warning}`),
    ...result.errors.map((error) => `error: ${error}`),
    `contract: ${result.packs.length} pack(s), ${result.warnings.length} warning(s), ${result.errors.length} error(s)`,
  ];
}

module.exports = {ROOT, loadContract, checkAll, formatResult, pngSize, walkFrames};
