#!/usr/bin/env node
'use strict';
/* Проверка физического контракта персонажей. */
const {checkPhysics, formatPhysicsResult} = require('./physics-contract.cjs');

try {
  const result = checkPhysics();
  for (const line of formatPhysicsResult(result)) {
    if (line.startsWith('error: ')) console.error(line);
    else if (line.startsWith('warning: ')) console.warn(line);
    else console.log(line);
  }
  process.exit(result.errors.length ? 1 : 0);
} catch (error) {
  console.error('CHECK-PHYSICS: ' + (error && error.message || error));
  process.exit(1);
}
