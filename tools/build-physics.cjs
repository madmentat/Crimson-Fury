#!/usr/bin/env node
'use strict';
/* Генерирует assets/fighters/physics.js из physics-contract.json и проверяет его. */
const {writePhysics, checkPhysics, formatPhysicsResult} = require('./physics-contract.cjs');

try {
  writePhysics();
  const result = checkPhysics();
  for (const line of formatPhysicsResult(result)) {
    if (line.startsWith('error: ')) console.error(line);
    else if (line.startsWith('warning: ')) console.warn(line);
    else console.log(line);
  }
  if (result.errors.length) process.exit(1);
} catch (error) {
  console.error('BUILD-PHYSICS: ' + (error && error.message || error));
  process.exit(1);
}
