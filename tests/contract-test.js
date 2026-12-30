'use strict';
/* Жёсткая проверка контрактов: спрайты (contract.json) и физика
   (physics-contract.json). */
const assert = require('assert');
const {checkAll} = require('../tools/fighter-contract.cjs');
const {checkPhysics} = require('../tools/physics-contract.cjs');

const result = checkAll();
assert.strictEqual(
  result.errors.length,
  0,
  'Контракт спрайтов нарушен:\n' + result.errors.map((line) => ' - ' + line).join('\n')
);

const ids = result.packs.map((pack) => pack.id);
for (const expected of ['ninja', 'samurai', 'gopnik', 'robot', 'priest', 'monk']) {
  assert(ids.includes(expected), 'в проверке нет пака ' + expected);
}
assert(result.packs.some((pack) => pack.id === 'priest') &&
  result.packs.some((pack) => pack.id === 'monk'),
  'новые паки должны проверяться');

const physics = checkPhysics();
assert.strictEqual(
  physics.errors.length,
  0,
  'Физический контракт нарушен:\n' + physics.errors.map((line) => ' - ' + line).join('\n')
);
assert.strictEqual(physics.characters, 8, 'в физическом контракте восемь персонажей');

for (const warning of result.warnings) console.log('warning: ' + warning);
for (const warning of physics.warnings) console.log('warning: ' + warning);
console.log('КОНТРАКТЫ СПРАЙТОВ И ФИЗИКИ: ВСЕ ПРОВЕРКИ ПРОШЛИ (' +
  result.packs.length + ' паков, ' + physics.characters + ' персонажей)');
